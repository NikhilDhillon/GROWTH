import { useIsFocused } from "@react-navigation/native";
import { Modal, type ModalProps } from "react-native";

import { isIron } from "@/utils/ironTheme";

/**
 * A Modal that belongs to its page. A native Modal sits above every page, so on phones a link or a
 * Live Activity tap that opens another page would leave the old sheet covering it. This one hides
 * with its page and comes back with it; Classic and web keep the plain Modal.
 */
export function SheetModal({ visible = true, ...props }: ModalProps) {
  const focused = useIsFocused();
  return <Modal {...props} visible={visible && (focused || !isIron)} />;
}
