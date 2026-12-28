import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  auth: { user: { id: 'u1' } as { id: string } | null, isDemo: false },
  toast: { success: vi.fn(), error: vi.fn() },
  writeText: vi.fn(async () => undefined),
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: h.invoke } } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));
vi.mock('sonner', () => ({ toast: h.toast }));

import { ClaudeConnectorRows } from '@/components/profile/ClaudeConnectorRows';

beforeEach(() => {
  h.invoke.mockReset();
  h.toast.success.mockClear();
  h.toast.error.mockClear();
  h.writeText.mockClear();
  h.auth.user = { id: 'u1' };
  h.auth.isDemo = false;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: h.writeText } });
});

describe('ClaudeConnectorRows', () => {
  it('renders the row and the connector URL', () => {
    render(<ClaudeConnectorRows />);
    expect(screen.getByText('Claude connector')).toBeTruthy();
    expect(screen.getByText('Talk to Claude to start timers and log time')).toBeTruthy();
    expect(screen.getByTestId('claude-connector-url').textContent).toMatch(/\/functions\/v1\/eol-mcp$/);
  });

  it('Copy key mints with kind mcp and copies the token', async () => {
    h.invoke.mockResolvedValue({ data: { token: 'eolm_synthetic' }, error: null });
    render(<ClaudeConnectorRows />);
    fireEvent.click(screen.getByLabelText('Copy Claude connector key'));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.invoke).toHaveBeenCalledWith('widget-api', { body: { action: 'create-token', kind: 'mcp' } });
    expect(h.writeText).toHaveBeenCalledWith('eolm_synthetic');
    expect(h.toast.success.mock.calls[0][0]).toBe("Key copied. Paste it into Claude as the API key. It won't be shown again.");
  });

  it('shows the error toast when minting fails', async () => {
    h.invoke.mockResolvedValue({ data: null, error: new Error('x') });
    render(<ClaudeConnectorRows />);
    fireEvent.click(screen.getByLabelText('Copy Claude connector key'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Couldn't create a key. Try again."));
    expect(h.writeText).not.toHaveBeenCalled();
  });

  it('Revoke asks first, then revokes only the mcp kind', async () => {
    h.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    render(<ClaudeConnectorRows />);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(h.invoke).not.toHaveBeenCalled();
    const buttons = await screen.findAllByRole('button', { name: 'Revoke' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(h.invoke).toHaveBeenCalledWith('widget-api', { body: { action: 'revoke-tokens', kind: 'mcp' } }));
  });

  it('is hidden in demo mode and never calls supabase', () => {
    h.auth.isDemo = true;
    const { container } = render(<ClaudeConnectorRows />);
    expect(container.firstChild).toBeNull();
    expect(h.invoke).not.toHaveBeenCalled();
  });
});
