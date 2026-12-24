from django.db import migrations


def open_chats(apps, schema_editor):
    """Customers and companies that already have requests get their chat, marked as read."""
    TransportRequest = apps.get_model("transport", "TransportRequest")
    TransportChat = apps.get_model("transport", "TransportChat")
    newest_per_pair = TransportRequest.objects.order_by(
        "requester_id", "provider_id", "-updated_at", "-id"
    ).distinct("requester_id", "provider_id")
    TransportChat.objects.bulk_create(
        [
            TransportChat(
                customer_id=req.requester_id,
                provider_id=req.provider_id,
                last_sender_id=req.requester_id,
                last_message_at=req.updated_at,
                customer_read_at=req.updated_at,
                provider_read_at=req.updated_at,
            )
            for req in newest_per_pair
        ],
        ignore_conflicts=True,
    )


class Migration(migrations.Migration):
    dependencies = [("transport", "0002_transport_chats")]

    operations = [migrations.RunPython(open_chats, migrations.RunPython.noop)]
