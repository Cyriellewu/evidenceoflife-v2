import lightLogo from '@/assets/evidence-logo-light.png';
import darkLogo from '@/assets/evidence-logo-dark.png';
import markLogo from '@/assets/evidence-logo-mark.png';
import { cn } from '@/lib/utils';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';

interface BrandLogoProps {
  alt?: string;
  className?: string;
  /**
   * `full` — original PNG with plate (landing / auth).
   * `mark` — same path + sun artwork, white plate punched out (drawer / chrome).
   */
  variant?: 'full' | 'mark';
}

export function BrandLogo({
  alt = 'Evidence of Life',
  className,
  variant = 'full',
}: BrandLogoProps) {
  // Follows the chosen theme (.dark/.light on <html>), not just the OS setting.
  const isDark = useIsDarkMode();
  if (variant === 'mark') {
    return (
      <img
        src={markLogo}
        alt={alt}
        className={cn('object-contain', className)}
        draggable={false}
      />
    );
  }

  return (
    <img
      src={isDark ? darkLogo : lightLogo}
      alt={alt}
      className={cn('object-contain', className)}
      draggable={false}
    />
  );
}
