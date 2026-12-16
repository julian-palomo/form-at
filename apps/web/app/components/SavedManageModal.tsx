import { Button, Modal } from "@form-at/ui";

import { fmtBytes } from "~/utils/fmt";

type Props = {
  open: boolean;
  onClose: () => void;
  onRemove: () => void;
  setTitle: string;
  bytesTotal: number;
};

// Per-set manage modal, opened from the set page's `[ saved · NNMB ]` and, in
// the sets page's saved list, from a card's saved mark. Minimal: confirms the
// set is saved, shows the real on-device size, offers `remove from library`
// as the inverse action.
export function SavedManageModal({ open, onClose, onRemove, setTitle, bytesTotal }: Props) {
  const handleRemove = () => {
    onRemove();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Manage saved offline set"
      title={
        <div className="text-xs text-grey tracking-widest truncate">
          › <span className="text-white">offline_library</span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-grey leading-relaxed">
          <span className="text-white">{setTitle}</span> is saved to your offline library —{" "}
          <span className="text-white">{fmtBytes(bytesTotal)}</span> on this device. plays without a
          network connection.
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" onClick={handleRemove} className="text-left">
            remove_from_library
          </Button>
          <Button variant="secondary" onClick={onClose} className="text-left">
            keep
          </Button>
        </div>
      </div>
    </Modal>
  );
}
