import React from 'react';
import { Button, ButtonSize, ButtonVariant } from './Button';
import { Tooltip } from '../../ui/Tooltip';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  /** Conteúdo do tooltip (opt-in). Se omitido, usa o `title` nativo. */
  tooltip?: React.ReactNode;
  variant?: ButtonVariant;
  size?: Exclude<ButtonSize, 'lg'>;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(({
  label,
  tooltip,
  children,
  ...props
}, ref) => {
  const button = (
    <Button ref={ref} {...props} size={props.size || 'icon'} aria-label={label} title={props.title || label}>
      {children}
    </Button>
  );
  if (!tooltip) return button;
  return <Tooltip content={tooltip}>{button}</Tooltip>;
});

IconButton.displayName = 'IconButton';
