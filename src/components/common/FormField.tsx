import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const CONTROL_BASE =
  'w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500';

interface FieldWrapperProps {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
}

export function FormField({ id, label, children, className = '' }: FieldWrapperProps) {
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  wrapperClassName?: string;
}

export function TextInput({
  id,
  label,
  className = '',
  wrapperClassName = '',
  ...rest
}: TextInputProps) {
  return (
    <FormField id={id} label={label} className={wrapperClassName}>
      <input id={id} className={`${CONTROL_BASE} ${className}`} {...rest} />
    </FormField>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  wrapperClassName?: string;
}

export function TextArea({
  id,
  label,
  className = '',
  wrapperClassName = '',
  ...rest
}: TextAreaProps) {
  return (
    <FormField id={id} label={label} className={wrapperClassName}>
      <textarea id={id} className={`${CONTROL_BASE} ${className}`} {...rest} />
    </FormField>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  wrapperClassName?: string;
}

export function SelectField({
  id,
  label,
  className = '',
  wrapperClassName = '',
  children,
  ...rest
}: SelectFieldProps) {
  return (
    <FormField id={id} label={label} className={wrapperClassName}>
      <select id={id} className={`${CONTROL_BASE} ${className}`} {...rest}>
        {children}
      </select>
    </FormField>
  );
}
