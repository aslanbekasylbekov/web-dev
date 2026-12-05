/** Shows an error (ApiError or string) or a success message. Renders nothing when empty. */
export default function Alert({ error, success, onClose }) {
  const message = error ? error.message || String(error) : success
  if (!message) return null
  return (
    <div className={`alert ${error ? 'alert-error' : 'alert-success'}`} role={error ? 'alert' : 'status'}>
      <span>{message}</span>
      {onClose && (
        <button type="button" className="alert-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      )}
    </div>
  )
}
