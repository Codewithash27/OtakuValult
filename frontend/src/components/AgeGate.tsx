import { useEffect, useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { useToast } from './Toast'
import { AGE_GATE_EVENT, confirmAdult, useContentMode } from '../hooks/useAdultFilter'

/** Asks once per account "Are you 18 or older?" before 18+ mode opens. */
export function AgeGate() {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [, setMode] = useContentMode()
  const { showToast } = useToast()

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(AGE_GATE_EVENT, show)
    return () => window.removeEventListener(AGE_GATE_EVENT, show)
  }, [])

  const yes = async () => {
    setSaving(true)
    try {
      await confirmAdult()
      setOpen(false)
      setMode('creamy')
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save your answer', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ConfirmDialog
      isOpen={open}
      title="Are you 18 or older?"
      message="Creamy mode shows adult content with fictional adult characters. Only open it if you are 18 or older."
      confirmLabel="Yes, I am 18+"
      cancelLabel="No, stay in Clean"
      isLoading={saving}
      onConfirm={yes}
      onCancel={() => setOpen(false)}
    />
  )
}
