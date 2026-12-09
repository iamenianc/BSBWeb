import type { InstallPlatformHint } from '../../utils/usePwaInstall';
import { ModalDialog } from './ModalDialog';

interface InstallAppDialogProps {
  open: boolean;
  platformHint: InstallPlatformHint;
  onClose: () => void;
}

export function InstallAppDialog({ open, platformHint, onClose }: InstallAppDialogProps) {
  return (
    <ModalDialog open={open} title="Add to Your Device" onClose={onClose}>
      <div className="install-guide">
        <div className="install-guide__hero">
          <span className="home-brand__monogram install-guide__icon" aria-hidden="true">
            SB
          </span>
          <div>
            <p className="install-guide__title">Student’s Bible</p>
            <p className="install-guide__desc">
              Launch full-screen from your home screen or desktop without browser bars, keeping
              your highlights, notes, and reading place on this device.
            </p>
          </div>
        </div>

        {platformHint === 'ios' ? (
          <div className="install-guide__section">
            <h2 className="settings-label">Safari on iPhone &amp; iPad</h2>
            <ol className="install-guide__steps">
              <li>
                Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and choose <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> to place <strong>Bible (BSB)</strong> alongside your apps.
              </li>
            </ol>
          </div>
        ) : platformHint === 'macos-safari' ? (
          <div className="install-guide__section">
            <h2 className="settings-label">Safari on Mac</h2>
            <ol className="install-guide__steps">
              <li>
                Open the <strong>File</strong> menu (or click the <strong>Share</strong> button in
                the toolbar).
              </li>
              <li>
                Choose <strong>Add to Dock…</strong>
              </li>
              <li>
                Click <strong>Add</strong> to keep <strong>Student’s Bible</strong> in your
                Dock as a standalone app.
              </li>
            </ol>
          </div>
        ) : platformHint === 'android' ? (
          <div className="install-guide__section">
            <h2 className="settings-label">Add from Your Browser</h2>
            <ol className="install-guide__steps">
              <li>
                Open your browser menu (<strong>⋮</strong>) in the top corner.
              </li>
              <li>
                Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </li>
              <li>Confirm to add <strong>Bible (BSB)</strong> to your device.</li>
            </ol>
          </div>
        ) : (
          <div className="install-guide__section">
            <h2 className="settings-label">Install from Your Browser</h2>
            <ol className="install-guide__steps">
              <li>
                In Chrome or Edge, click the <strong>Install</strong> icon at the right edge of the
                address bar, or open the browser menu and select{' '}
                <strong>Cast, save, and share → Install page as app</strong>.
              </li>
              <li>
                In Safari on macOS, choose <strong>File → Add to Dock…</strong>
              </li>
            </ol>
          </div>
        )}

        <div className="install-guide__actions">
          <button type="button" className="editorial-btn editorial-btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
