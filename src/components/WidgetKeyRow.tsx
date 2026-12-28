import { Smartphone } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useWidgetKeyCopy } from '@/hooks/useWidgetKeyCopy';
import { ROW_CLASS, RowBody, RowValue } from '@/components/profile/settingsList';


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
      className={`${ROW_CLASS} transition-colors hover:bg-secondary/40 disabled:opacity-60 disabled:hover:bg-transparent`}
    >
      {/* The Scriptable step is in the toast after copying, not under the row. */}
      <RowBody icon={Smartphone} hue="lavender" label={zh ? 'iPhone 小组件' : 'iPhone widget'}>
        {enabled && <RowValue>{zh ? '复制钥匙' : 'Copy key'}</RowValue>}
      </RowBody>
    </button>
  );
}
