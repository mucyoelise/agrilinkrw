import { Button, type ButtonProps } from './button'
import { Spinner } from './spinner'

type SubmitButtonProps = ButtonProps & { pending: boolean; pendingLabel: string }

export function SubmitButton({ pending, pendingLabel, children, ...props }: SubmitButtonProps) {
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? (
        <>
          <Spinner />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  )
}
