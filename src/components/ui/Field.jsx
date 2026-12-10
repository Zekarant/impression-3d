export default function Field({ label, htmlFor, required, hint, children, className = '' }) {
  const Caption = htmlFor ? 'label' : 'div';

  return (
    <div className={className}>
      <Caption htmlFor={htmlFor} className="block mb-1.5">
        <span className="text-xs font-medium text-zinc-700 uppercase tracking-wider">
          {label}
          {required && <span aria-hidden="true" className="text-[var(--brand-solid)] ml-0.5">*</span>}
        </span>
        {hint && <span className="block text-xs text-zinc-600 mt-0.5 normal-case font-normal tracking-normal">{hint}</span>}
      </Caption>
      {children}
    </div>
  );
}
