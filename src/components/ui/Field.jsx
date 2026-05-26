export default function Field({ label, required, hint, children, className = '' }) {
  return (
    <div className={className}>
      <label className="block mb-1.5">
        <span className="text-xs font-medium text-zinc-700 uppercase tracking-wider">
          {label}
          {required && <span className="text-violet-600 ml-0.5">*</span>}
        </span>
        {hint && <div className="text-xs text-zinc-500 mt-0.5 normal-case font-normal tracking-normal">{hint}</div>}
      </label>
      {children}
    </div>
  );
}
