import { FileIcon, FolderIcon } from "lucide-react";
import { isPathOnly, machineFileName, machineFileNote, machineFilePath, type MachineFileRecord, type MachineFileState } from "../../shared/machineFiles";
import { useBridgeQuery } from "../useBridgeQuery";

function Label({ record: { file }, pathOnly, note }: { readonly record: MachineFileRecord; readonly pathOnly: boolean; readonly note: string }) {
  const name = machineFileName(file), Icon = file.kind === "directory" ? FolderIcon : FileIcon;
  return <span className="machine-file" title={`${file.machine}: ${machineFilePath(file)}\n${note}`} role="note" aria-label={`${name} on ${file.machine}. ${note}`}>
    <Icon size={12} aria-hidden="true" /><span className="machine-file-name">{name}</span><span className="machine-file-place">{file.machine}{pathOnly ? ", path only" : ""}</span>
  </span>;
}
/** A file of another machine in a message that is not sent yet. `where` changes with the machines and with where the chat runs: what the agent will get hangs on both. */
export function MachineFileLabel({ record, where }: { readonly record: MachineFileRecord; readonly where: string }) {
  const { file } = record, asked = useBridgeQuery<MachineFileState>("machineFileState", { record }, file.kind === "directory" ? null : `${record.contextId}:${where}`, 0);
  const state = file.kind === "directory" ? "folder" : asked.data;
  return <span className="text-chip context-chip" data-machine-file={state}><Label record={record} pathOnly={isPathOnly(state)} note={asked.error ?? machineFileNote(state, file.machine)} /></span>;
}
export function SentMachineFile({ record }: { readonly record: MachineFileRecord }) {
  const pathOnly = !record.file.copy;
  return <Label record={record} pathOnly={pathOnly} note={pathOnly ? "The agent got its path, not its content." : "The agent got a copy, made when the message was sent."} />;
}
