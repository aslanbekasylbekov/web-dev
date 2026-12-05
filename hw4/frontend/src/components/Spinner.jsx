export default function Spinner({ label = 'Loading...', inline = false }) {
  return (
    <div className={inline ? 'spinner spinner-inline' : 'spinner'} role="status">
      <span className="spinner-circle" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}
