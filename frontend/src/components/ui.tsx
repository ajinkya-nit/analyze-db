import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { IconTile, type IconTone } from './IconTile';

export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function PageTitle({ title, description, icon, iconTone }: {
  title: string;
  description: string;
  icon: LucideIcon;
  iconTone: IconTone;
}) {
  return (
    <div className="page-title">
      <IconTile icon={icon} tone={iconTone} size="lg"/>
      <div><h1>{title}</h1><p>{description}</p></div>
    </div>
  );
}

export function SectionHeader({ title, subtitle, action, icon, iconTone }: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: LucideIcon;
  iconTone?: IconTone;
}) {
  return (
    <div className="section-header">
      <div className="section-title">
        {icon && <IconTile icon={icon} tone={iconTone} size="sm"/>}
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      </div>
      {action}
    </div>
  );
}

export function Metric({ label, value, detail, icon, tone = 'neutral', iconTone = 'green' }: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: 'neutral' | 'success' | 'warning';
  iconTone?: IconTone;
}) {
  return (
    <div className="metric">
      <IconTile icon={icon} tone={iconTone}/>
      <div className="metric-copy">
        <span className="metric-label">{label}</span>
        <strong>{value}</strong>
        <span className={`metric-detail ${tone}`}>{detail}</span>
      </div>
    </div>
  );
}
