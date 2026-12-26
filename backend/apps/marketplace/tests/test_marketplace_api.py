"""Phase 4: seller profiles, listings, photos, public catalog and private inquiries."""

from datetime import timedelta
from decimal import Decimal
from io import BytesIO

import pytest
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone
from PIL import Image

from apps.crops.models import CropType, PlantingCycle
from apps.farms.models import Plot
from apps.locations.models import AdministrativeArea
from apps.marketplace.models import Inquiry, InquiryMessage, Listing, ListingPhoto, SellerProfile
from apps.marketplace.views import WriteThrottle

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def u(name, *args):
    return reverse(f"v1:{name}", args=args)


@pytest.fixture
def seller_user(make_user):
    return make_user(first_name="Jean", last_name="Habimana", email="jean@example.com")


@pytest.fixture
def buyer(make_user):
    return make_user(first_name="Aline", last_name="Uwase", email="aline@example.com")


@pytest.fixture
def stranger(make_user):
    return make_user(first_name="Eric", email="eric@example.com")


def make_profile(user, district, seller_type="producer", name="Jean's Fresh Farm", **extra):
    return SellerProfile.objects.create(
        user=user, shop_name=name, seller_type=seller_type, district=district, **extra
    )


@pytest.fixture
def shop(seller_user, district):
    return make_profile(seller_user, district)


def listing_payload(district, **extra):
    return {
        "title": "Irish potatoes (Kinigi)",
        "description": "Fresh, sorted, 100 kg bags.",
        "category": "crop_produce",
        "quantity": "2000",
        "unit": "kg",
        "price_rwf": "450",
        "district": district.pk,
        "status": "published",
        **extra,
    }


def publish(client, district, **extra):
    response = client.post(
        u("market-my-listings"), listing_payload(district, **extra), format="json"
    )
    assert response.status_code == 201, response.json()
    return response.json()


def photo_file(fmt="JPEG", size=(2400, 1800), name="IMG_2026_GPS.jpg", with_gps=True):
    image = Image.new("RGB", size, (60, 140, 60))
    buffer = BytesIO()
    kwargs = {}
    if with_gps and fmt == "JPEG":
        exif = Image.Exif()
        exif[0x010F] = "PhoneMaker"  # camera make
        exif[0x8825] = {1: "S", 2: (1.0, 57.0, 0.0), 3: "E", 4: (30.0, 3.0, 0.0)}  # GPS
        kwargs["exif"] = exif.tobytes()
    image.save(buffer, format=fmt, **kwargs)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=f"image/{fmt.lower()}")


# --- Seller profiles --------------------------------------------------------------------------
def test_confirmed_email_required_for_seller_profile(client_for, make_user, district) -> None:
    unverified = make_user(verified=False, roles=["farmer"])
    payload = {"shop_name": "Shop", "seller_type": "producer", "district": district.pk}
    assert client_for(unverified).post(u("market-my-profile"), payload).status_code == 403
    verified = make_user(roles=["farmer"])
    response = client_for(verified).post(u("market-my-profile"), payload)
    assert response.status_code == 201
    assert response.json()["review_status"] == "not_reviewed"
    assert client_for(verified).post(u("market-my-profile"), payload).status_code == 400


def test_shop_names_unique(client_for, shop, make_user, district) -> None:
    response = client_for(make_user(roles=["supplier"])).post(
        u("market-my-profile"),
        {"shop_name": "  JEAN'S FRESH FARM ", "seller_type": "supplier", "district": district.pk},
    )
    assert response.status_code == 400 and "shop_name" in response.json()


def test_public_seller_page_has_no_personal_data(api, shop) -> None:
    body = api.get(u("market-seller", shop.pk)).json()
    assert set(body) == {
        "id",
        "shop_name",
        "seller_type",
        "description",
        "reviewed",
        "location",
        "member_since",
        "listing_count",
    }
    text = str(body)
    assert "jean@example.com" not in text and "Habimana" not in text
    assert body["reviewed"] is False


def test_suspended_shop_is_hidden(api, client_for, seller_user, shop, district) -> None:
    listing = publish(client_for(seller_user), district)
    shop.suspended_at = timezone.now()
    shop.save()
    assert api.get(u("market-seller", shop.pk)).status_code == 404
    assert api.get(u("market-listing", listing["id"])).status_code == 404
    assert api.get(u("market-listings")).json()["count"] == 0
    assert (
        client_for(seller_user)
        .post(u("market-my-listings"), listing_payload(district), format="json")
        .status_code
        == 403
    )


# --- Listings ---------------------------------------------------------------------------------
def test_publish_listing_and_find_it_publicly(api, client_for, seller_user, shop, district) -> None:
    client = client_for(seller_user)
    draft = publish(client, district, status="draft")
    assert draft["published_at"] is None
    assert api.get(u("market-listing", draft["id"])).status_code == 404
    assert api.get(u("market-listings")).json()["count"] == 0

    published = client.patch(
        u("market-my-listing", draft["id"]), {"status": "published"}, format="json"
    ).json()
    assert published["published_at"] is not None
    found = api.get(u("market-listings") + "?q=potatoes").json()
    assert [row["id"] for row in found["results"]] == [draft["id"]]
    detail = api.get(u("market-listing", draft["id"])).json()
    assert detail["price_rwf"] == "450.00" and detail["unit"] == "kg"
    assert detail["location"]["district"]["name"] == "Musanze"
    assert detail["seller"] == {"id": shop.pk, "shop_name": "Jean's Fresh Farm", "reviewed": False}

    client.patch(u("market-my-listing", draft["id"]), {"status": "closed"}, format="json")
    assert api.get(u("market-listing", draft["id"])).status_code == 404


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"quantity": "0"}, "quantity"),
        ({"price_rwf": "0"}, "price_rwf"),
        ({"price_rwf": "-5"}, "price_rwf"),
        ({"unit": "sack"}, "unit"),
        ({"category": "fertilizer"}, "category"),  # producer shop cannot list inputs
        ({"title": "  "}, "title"),
        ({"status": "sold"}, "status"),
    ],
)
def test_listing_validation(client_for, seller_user, shop, district, extra, field) -> None:
    response = client_for(seller_user).post(
        u("market-my-listings"), listing_payload(district, **extra), format="json"
    )
    assert response.status_code == 400 and field in response.json(), response.json()
    assert not Listing.objects.exists()


def test_supplier_lists_inputs(client_for, make_user, district) -> None:
    supplier = make_user()
    make_profile(supplier, district, seller_type="supplier", name="Agro Inputs Ltd")
    client = client_for(supplier)
    assert (
        publish(client, district, category="fertilizer", title="NPK 17-17-17", unit="bag")[
            "category"
        ]
        == "fertilizer"
    )
    response = client.post(u("market-my-listings"), listing_payload(district), format="json")
    assert response.status_code == 400  # suppliers do not list crop produce


def test_listing_requires_seller_profile(client_for, make_user, district) -> None:
    response = client_for(make_user()).post(
        u("market-my-listings"), listing_payload(district), format="json"
    )
    assert response.status_code == 404


def test_other_users_cannot_touch_my_listing(
    client_for, seller_user, shop, stranger, district
) -> None:
    listing = publish(client_for(seller_user), district)
    make_profile(stranger, district, name="Other shop")
    client = client_for(stranger)
    assert client.get(u("market-my-listing", listing["id"])).status_code == 404
    assert (
        client.patch(
            u("market-my-listing", listing["id"]), {"price_rwf": "1"}, format="json"
        ).status_code
        == 404
    )
    assert client.delete(u("market-my-listing", listing["id"])).status_code == 404
    assert (
        client.post(
            u("market-my-photos", listing["id"]), {"image": photo_file()}, format="multipart"
        ).status_code
        == 404
    )
    assert Listing.objects.get().price_rwf == Decimal("450")


def test_search_finds_shop_names(api, client_for, seller_user, shop, district) -> None:
    listing = publish(client_for(seller_user), district)
    found = api.get(u("market-listings") + "?q=jean potatoes").json()["results"]
    assert [row["id"] for row in found] == [listing["id"]]
    assert api.get(u("market-listings") + "?q=nobody").json()["results"] == []


def test_search_filters_and_ordering(
    api, client_for, seller_user, shop, district, other_district, make_user
) -> None:
    client = client_for(seller_user)
    cheap = publish(client, district, title="Beans", price_rwf="900", unit="kg")
    pricey = publish(client, other_district, title="Avocados", price_rwf="3000", unit="crate")
    supplier = make_user()
    make_profile(supplier, district, seller_type="supplier", name="Agro")
    seed = publish(
        client_for(supplier), district, category="seeds", title="Bean seed", price_rwf="1500"
    )

    def ids(query):
        return [r["id"] for r in api.get(u("market-listings") + query).json()["results"]]

    assert set(ids("")) == {cheap["id"], pricey["id"], seed["id"]}
    assert set(ids("?category=produce")) == {cheap["id"], pricey["id"]}
    assert ids("?category=inputs") == [seed["id"]]
    assert set(ids("?q=bean")) == {cheap["id"], seed["id"]}
    assert ids(f"?district={other_district.pk}") == [pricey["id"]]
    assert set(ids(f"?province={district.parent_id}")) == {cheap["id"], seed["id"]}
    assert ids("?price_min=1000&price_max=2000") == [seed["id"]]
    assert ids("?ordering=price") == [cheap["id"], seed["id"], pricey["id"]]
    assert ids(f"?seller={shop.pk}&ordering=-price") == [pricey["id"], cheap["id"]]
    for bad in ("?category=gold", "?price_min=abc", "?ordering=title", "?district=x"):
        assert api.get(u("market-listings") + bad).status_code == 400


def test_listing_from_own_farm_record_stays_private(
    api, client_for, seller_user, shop, district, make_farm, add_member, make_user
) -> None:
    farm = make_farm(seller_user, name="Habimana Hill Farm")
    plot = Plot.objects.create(farm=farm, name="Valley", area_value=1, area_unit="hectare")
    maize = CropType.objects.get(name="Maize", farm=None)
    cycle = PlantingCycle.objects.create(
        farm=farm,
        plot=plot,
        crop_type=maize,
        planting_date=timezone.localdate() - timedelta(days=100),
    )
    other_owner = make_user()
    other_farm = make_farm(other_owner, name="Not mine")
    other_plot = Plot.objects.create(farm=other_farm, name="X", area_value=1, area_unit="hectare")
    foreign = PlantingCycle.objects.create(
        farm=other_farm, plot=other_plot, crop_type=maize, planting_date=timezone.localdate()
    )
    worker_farm = make_farm(other_owner, name="Worked on")
    add_member(worker_farm, seller_user, "worker")
    worker_plot = Plot.objects.create(farm=worker_farm, name="W", area_value=1, area_unit="hectare")
    worked = PlantingCycle.objects.create(
        farm=worker_farm, plot=worker_plot, crop_type=maize, planting_date=timezone.localdate()
    )
    client = client_for(seller_user)

    for cycle_id in (foreign.pk, worked.pk):
        response = client.post(
            u("market-my-listings"), listing_payload(district, source_cycle=cycle_id), format="json"
        )
        assert response.status_code == 400 and "source_cycle" in response.json()
    listing = publish(client, district, source_cycle=cycle.pk)
    assert listing["source"]["kind"] == "planting_cycle" and listing["source"]["id"] == cycle.pk

    public = api.get(u("market-listing", listing["id"])).json()
    text = str(public)
    assert "source" not in public and "Habimana Hill Farm" not in text and "Valley" not in text
    sources = client.get(u("market-sources")).json()
    assert [c["id"] for c in sources["planting_cycles"]] == [cycle.pk]
    # The farm record is untouched by listing changes.
    client.patch(
        u("market-my-listing", listing["id"]), {"quantity": "1", "status": "closed"}, format="json"
    )
    cycle.refresh_from_db()
    assert cycle.status == "growing"


def test_delete_only_without_inquiries(client_for, seller_user, shop, buyer, district) -> None:
    client = client_for(seller_user)
    fresh = publish(client, district, title="Fresh")
    asked = publish(client, district, title="Asked")
    client_for(buyer).post(u("market-start-inquiry", asked["id"]), {"message": "Hi"}, format="json")
    assert client.delete(u("market-my-listing", asked["id"])).status_code == 400
    assert client.delete(u("market-my-listing", fresh["id"])).status_code == 204


# --- Photos -----------------------------------------------------------------------------------
def test_photo_is_reencoded_without_metadata(client_for, seller_user, shop, district) -> None:
    client = client_for(seller_user)
    listing = publish(client, district)
    upload = photo_file()
    with Image.open(BytesIO(upload.read())) as original:
        assert original.getexif().get(0x8825)  # the source really has GPS data
    upload.seek(0)
    response = client.post(
        u("market-my-photos", listing["id"]), {"image": upload}, format="multipart"
    )
    assert response.status_code == 201, response.json()
    body = response.json()
    assert (body["width"], body["height"]) == (1600, 1200)
    photo = ListingPhoto.objects.get()
    assert "IMG_2026_GPS" not in photo.image.name and photo.image.name.endswith(".jpg")
    with Image.open(photo.image.path) as stored:
        assert stored.format == "JPEG"
        assert dict(stored.getexif()) == {}


@pytest.mark.parametrize(
    "upload",
    [
        SimpleUploadedFile("notes.jpg", b"definitely not an image", content_type="image/jpeg"),
        "gif",
        "big",
    ],
)
def test_photo_validation(client_for, seller_user, shop, district, upload) -> None:
    client = client_for(seller_user)
    listing = publish(client, district)
    if upload == "gif":
        buffer = BytesIO()
        Image.new("RGB", (10, 10)).save(buffer, format="GIF")
        upload = SimpleUploadedFile("a.gif", buffer.getvalue(), content_type="image/gif")
    elif upload == "big":
        upload = SimpleUploadedFile(
            "big.jpg", b"0" * (5 * 1024 * 1024 + 1), content_type="image/jpeg"
        )
    response = client.post(
        u("market-my-photos", listing["id"]), {"image": upload}, format="multipart"
    )
    assert response.status_code == 400 and "image" in response.json()
    assert not ListingPhoto.objects.exists()


def test_at_most_five_photos(client_for, seller_user, shop, district) -> None:
    client = client_for(seller_user)
    listing = publish(client, district)
    for _ in range(5):
        response = client.post(
            u("market-my-photos", listing["id"]),
            {"image": photo_file(size=(40, 30))},
            format="multipart",
        )
        assert response.status_code == 201
    response = client.post(
        u("market-my-photos", listing["id"]),
        {"image": photo_file(size=(40, 30))},
        format="multipart",
    )
    assert response.status_code == 400
    photo_id = ListingPhoto.objects.first().pk
    assert client.delete(u("market-my-photo", listing["id"], photo_id)).status_code == 204
    assert ListingPhoto.objects.count() == 4


# --- Inquiries --------------------------------------------------------------------------------
def test_inquiry_happy_path_and_privacy(
    api,
    client_for,
    seller_user,
    shop,
    buyer,
    stranger,
    district,
    django_capture_on_commit_callbacks,
) -> None:
    """Acceptance: publish, discover, inquire, seller sees it, others cannot."""
    listing = publish(client_for(seller_user), district)
    found = api.get(u("market-listings") + "?q=potatoes").json()["results"][0]
    buyer_client = client_for(buyer)
    with django_capture_on_commit_callbacks(execute=True):
        started = buyer_client.post(
            u("market-start-inquiry", found["id"]),
            {"message": "Can you deliver 500 kg to Musanze town?", "quantity_wanted": "500"},
            format="json",
        )
    assert started.status_code == 201, started.json()
    inquiry = started.json()
    assert inquiry["status"] == "open" and inquiry["role"] == "buyer"
    assert inquiry["counterpart"] == "Jean's Fresh Farm"

    # The seller gets a short email without the message itself.
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["jean@example.com"]
    assert "500 kg" not in mail.outbox[0].body

    seller_client = client_for(seller_user)
    assert seller_client.get(u("market-notifications")).json() == {
        "buying": 0,
        "selling": 1,
        "total": 1,
        "orders": {"buying": 0, "selling": 0, "total": 0},
    }
    inbox = seller_client.get(u("market-inquiries") + "?role=selling").json()["results"]
    assert [i["id"] for i in inbox] == [inquiry["id"]]
    assert inbox[0]["counterpart"] == "Aline U." and inbox[0]["unread"] is True
    thread = seller_client.get(u("market-inquiry", inquiry["id"])).json()
    assert "aline@example.com" not in str(thread)
    assert thread["messages"][0]["sender"] == "Aline U."
    assert seller_client.get(u("market-notifications")).json()["total"] == 0  # read now

    reply = seller_client.post(
        u("market-inquiry-messages", inquiry["id"]), {"message": "Yes, 450 RWF/kg."}, format="json"
    )
    assert reply.status_code == 201 and reply.json()["status"] == "answered"
    assert buyer_client.get(u("market-notifications")).json()["buying"] == 1
    again = buyer_client.post(
        u("market-inquiry-messages", inquiry["id"]), {"message": "Great, tomorrow?"}, format="json"
    )
    assert again.json()["status"] == "open" and len(again.json()["messages"]) == 3

    for path in (
        u("market-inquiry", inquiry["id"]),
        u("market-inquiry-messages", inquiry["id"]),
        u("market-inquiry-close", inquiry["id"]),
    ):
        response = (
            client_for(stranger).get(path)
            if path == u("market-inquiry", inquiry["id"])
            else client_for(stranger).post(path, {"message": "x"}, format="json")
        )
        assert response.status_code == 404, path
    assert client_for(stranger).get(u("market-inquiries")).json()["count"] == 0
    assert api.get(u("market-inquiries")).status_code == 403

    closed = buyer_client.post(u("market-inquiry-close", inquiry["id"])).json()
    assert closed["status"] == "closed"
    assert (
        seller_client.post(
            u("market-inquiry-messages", inquiry["id"]), {"message": "?"}, format="json"
        ).status_code
        == 400
    )
    # Closing is not a sale: the listing is still published with the same quantity.
    assert api.get(u("market-listing", listing["id"])).json()["quantity"] == "2000.000"
    # A new conversation can start after closing.
    assert (
        buyer_client.post(
            u("market-start-inquiry", listing["id"]), {"message": "Hi again"}, format="json"
        ).status_code
        == 201
    )


def test_inquiry_rules(client_for, make_user, seller_user, shop, buyer, district) -> None:
    client = client_for(seller_user)
    listing = publish(client, district)
    draft = publish(client, district, title="Draft", status="draft")
    buyer_client = client_for(buyer)

    assert (
        client.post(
            u("market-start-inquiry", listing["id"]), {"message": "me"}, format="json"
        ).status_code
        == 400
    )
    assert (
        buyer_client.post(
            u("market-start-inquiry", draft["id"]), {"message": "hi"}, format="json"
        ).status_code
        == 404
    )
    assert (
        client_for(make_user(verified=False))
        .post(u("market-start-inquiry", listing["id"]), {"message": "hi"}, format="json")
        .status_code
        == 403
    )
    assert (
        buyer_client.post(
            u("market-start-inquiry", listing["id"]), {"message": "  "}, format="json"
        ).status_code
        == 400
    )
    assert (
        buyer_client.post(
            u("market-start-inquiry", listing["id"]), {"message": "x" * 2001}, format="json"
        ).status_code
        == 400
    )
    assert (
        buyer_client.post(
            u("market-start-inquiry", listing["id"]), {"message": "first"}, format="json"
        ).status_code
        == 201
    )
    second = buyer_client.post(
        u("market-start-inquiry", listing["id"]), {"message": "again"}, format="json"
    )
    assert second.status_code == 400 and "inquiry" in second.json()
    assert Inquiry.objects.count() == 1


def test_inquiry_rate_limit(client_for, seller_user, shop, buyer, district, monkeypatch) -> None:
    monkeypatch.setattr(
        WriteThrottle, "THROTTLE_RATES", {**WriteThrottle.THROTTLE_RATES, "messages": "1/hour"}
    )
    listing = publish(client_for(seller_user), district)
    buyer_client = client_for(buyer)
    inquiry = buyer_client.post(
        u("market-start-inquiry", listing["id"]), {"message": "1"}, format="json"
    ).json()
    assert (
        buyer_client.post(
            u("market-inquiry-messages", inquiry["id"]), {"message": "2"}, format="json"
        ).status_code
        == 201
    )
    assert (
        buyer_client.post(
            u("market-inquiry-messages", inquiry["id"]), {"message": "3"}, format="json"
        ).status_code
        == 429
    )
    # Reading is not limited.
    assert buyer_client.get(u("market-inquiry", inquiry["id"])).status_code == 200


def test_public_endpoints_need_no_login_but_selling_does(api, shop, district) -> None:
    assert api.get(u("market-listings")).status_code == 200
    assert api.get(u("market-seller", shop.pk)).status_code == 200
    assert (
        api.post(u("market-my-listings"), listing_payload(district), format="json").status_code
        == 403
    )
    assert api.get(u("market-my-profile")).status_code == 403
    assert api.get(u("market-sources")).status_code == 403


def test_review_badge_is_admin_only(client_for, seller_user, shop, api) -> None:
    client = client_for(seller_user)
    client.patch(u("market-my-profile"), {"review_status": "reviewed"}, format="json")
    shop.refresh_from_db()
    assert shop.review_status == "not_reviewed"
    shop.review_status = "reviewed"
    shop.save()
    assert api.get(u("market-seller", shop.pk)).json()["reviewed"] is True


def test_listing_district_must_be_a_district(client_for, seller_user, shop, district) -> None:
    province = AdministrativeArea.objects.filter(level="province").first()
    payload = {**listing_payload(district), "district": province.pk}
    response = client_for(seller_user).post(u("market-my-listings"), payload, format="json")
    assert response.status_code == 400 and "district" in response.json()


# --- Messages inbox (DEC-67) --------------------------------------------------------------------
def test_chat_list_shows_photo_and_newest_message(
    client_for, seller_user, shop, buyer, stranger, district
) -> None:
    seller_client, buyer_client = client_for(seller_user), client_for(buyer)
    listing = publish(seller_client, district)
    other = publish(seller_client, district, title="Carrots")
    seller_client.post(
        u("market-my-photos", listing["id"]), {"image": photo_file()}, format="multipart"
    )
    chat = buyer_client.post(
        u("market-start-inquiry", listing["id"]), {"message": "Still available?"}, format="json"
    ).json()
    assert chat["listing"]["photo"]["url"]
    buyer_client.post(u("market-start-inquiry", other["id"]), {"message": "Hi"}, format="json")

    # The product page uses this filter to reopen an existing chat.
    [row] = buyer_client.get(u("market-inquiries") + f"?listing={listing['id']}").json()["results"]
    assert row["id"] == chat["id"] and row["listing"]["photo"]["url"]
    assert row["preview"] == {"kind": "message", "from_me": True, "text": "Still available?"}

    seller_client.post(
        u("market-inquiry-messages", chat["id"]), {"message": "Yes. " + "x" * 300}, format="json"
    )
    rows = buyer_client.get(u("market-inquiries")).json()["results"]
    assert rows[0]["id"] == chat["id"] and rows[0]["preview"]["from_me"] is False
    assert rows[0]["preview"]["text"].startswith("Yes.") and len(rows[0]["preview"]["text"]) == 140
    assert rows[1]["listing"]["photo"] is None

    offer = {"quantity": "10", "unit_price_rwf": "400"}
    made = buyer_client.post(u("market-make-offer", chat["id"]), offer, format="json")
    assert made.status_code == 201
    [row] = seller_client.get(u("market-inquiries") + f"?listing={listing['id']}").json()["results"]
    assert row["preview"] == {"kind": "offer", "from_me": False, "text": ""}

    outsider = client_for(stranger).get(u("market-inquiries") + f"?listing={listing['id']}")
    assert outsider.json()["count"] == 0
    assert buyer_client.get(u("market-inquiries") + "?listing=x").status_code == 400


def test_chat_emails_once_per_unread_stretch(
    client_for, seller_user, shop, buyer, district, django_capture_on_commit_callbacks
) -> None:
    listing = publish(client_for(seller_user), district)
    seller_client, buyer_client = client_for(seller_user), client_for(buyer)

    def send(client, pk) -> int:
        """Sends a message and returns how many emails it caused."""
        before = len(mail.outbox)
        with django_capture_on_commit_callbacks(execute=True):
            sent = client.post(u("market-inquiry-messages", pk), {"message": "x"}, format="json")
        assert sent.status_code == 201
        return len(mail.outbox) - before

    with django_capture_on_commit_callbacks(execute=True):
        chat = buyer_client.post(
            u("market-start-inquiry", listing["id"]), {"message": "Hi"}, format="json"
        ).json()
    assert len(mail.outbox) == 1 and f"/messages/{chat['id']}" in mail.outbox[0].body
    assert send(buyer_client, chat["id"]) == 0  # the seller has not opened the first one yet

    seller_client.get(u("market-inquiry", chat["id"]))
    assert send(buyer_client, chat["id"]) == 0  # the seller has the chat open

    # The seller left an hour ago with everything read: one email, then no more until they return.
    past = timezone.now() - timedelta(hours=1)
    InquiryMessage.objects.filter(inquiry=chat["id"]).update(created_at=past)
    Inquiry.objects.filter(pk=chat["id"]).update(seller_read_at=past)
    assert send(buyer_client, chat["id"]) == 1
    assert send(buyer_client, chat["id"]) == 0
    seller_client.get(u("market-inquiry", chat["id"]))
    assert send(buyer_client, chat["id"]) == 0
