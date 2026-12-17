import { Smartphone } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useWidgetKeyCopy } from '@/hooks/useWidgetKeyCopy';

const ROW = 'flex min-h-[48px] items-center gap-3 px-4 py-2.5';

/**
 * Settings row: copy the key that connects the iPhone home-screen widget
 * (Scriptable). Needs a real account, so the public demo shows it disabled.
 */
export function WidgetKeyRow() {
  const { lang } = useLanguage();
  const { user, isDemo } = useAuth();
  const copyKey = useWidgetKeyCopy();
  const zh = lang === 'zh';
  const enabled = !isDemo && !!user;
  const label = zh ? '连接小组件' : 'Connect widget';

  return (
    <button
      type="button"
      onClick={() => void copyKey()}
      disabled={!enabled}
      aria-label={label}
      title={zh ? '连接 iPhone 桌面小组件' : 'Connect the iPhone home-screen widget'}
      className={`${ROW} w-full text-left hover:bg-secondary/40 disabled:opacity-60 disabled:hover:bg-transparent`}
    >
      <Smartphone size={17} className="flex-shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-subhead text-foreground">{zh ? 'iPhone 小组件' : 'iPhone widget'}</span>
        <span className="mt-0.5 block text-footnote leading-snug text-muted-foreground">
          {enabled
            ? (zh ? '复制钥匙，在 Scriptable 里运行一次脚本。' : 'Copy the key, then run the script once in Scriptable.')
            : (zh ? '注册后即可连接。' : 'Sign up to connect.')}
        </span>
      </span>
      {enabled && <span className="text-subhead text-primary">{zh ? '复制钥匙' : 'Copy key'}</span>}
    </button>
  );
}
