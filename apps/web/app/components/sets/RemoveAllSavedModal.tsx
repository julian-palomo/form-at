import { Button, Modal } from "@form-at/ui";

import { fmtBytes } from "~/utils/fmt";

type Props = {
  open: boolean;
  onClose: () => void;
  onRemoveAll: () => void;
  count: number;
  bytes: number;
};

// The question before every saved set is removed at once: how many, how much
// space, and that nothing leaves the archive. Closing it any other way than
// `remove_all` removes nothing.
export function RemoveAllSavedModal({ open, onClose, onRemoveAll, count, bytes }: Props) {
  const handleRemoveAll = () => {
    onRemoveAll();
    onClose();
  };
  const setsLabel = count === 1 ? "1 set" : `${count} sets`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Remove all saved sets"
      title={
        <div className="text-xs text-grey tracking-widest truncate">
          › <span className="text-white">offline_library</span>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-grey leading-relaxed">
          remove <span className="text-white">{setsLabel}</span> from this phone and free{" "}
          <span className="text-white">{fmtBytes(bytes)}</span>? they stay in the archive: you can
          save them again whenever you have signal.
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" onClick={handleRemoveAll} className="text-left">
            remove_all
          </Button>
          <Button variant="secondary" onClick={onClose} className="text-left">
            keep
          </Button>
        </div>
      </div>
    </Modal>
  );
}
