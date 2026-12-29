import { Info } from 'lucide-react';
export function Notice({
  children,
  tone = 'info',
}: {
  children: React.ReactNode;
  tone?: 'info' | 'warning' | 'success';
}) {
  return (
    <div className={`notice ${tone}`}>
      <Info size={18} />
      <span>{children}</span>
    </div>
  );
}
