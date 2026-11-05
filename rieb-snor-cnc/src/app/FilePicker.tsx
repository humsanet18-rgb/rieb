import { useEffect, useRef } from 'react';
import { importSvgFiles } from '../features/design/actions';
import { addFiles } from './actions';

let open: (() => void) | null = null;

/** Opens the SVG file chooser from any screen. */
export const pickSvgFiles = (): void => open?.();

/**
 * The app's SVG file inputs, mounted once so any screen can open them: one adds designs for nesting, the other adds the
 * file's shapes to the Design page (File → Import SVG).
 */
export function FilePicker() {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    open = () => input.current?.click();
    return () => { open = null; };
  }, []);
  return (
    <>
      <input ref={input} type="file" accept=".svg,image/svg+xml" multiple hidden data-testid="file-input"
        onChange={e => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <input type="file" hidden multiple accept=".svg,image/svg+xml" data-testid="design-file-input"
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void importSvgFiles(files); }} />
    </>
  );
}
