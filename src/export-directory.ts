export async function pickExportDirectory<T>(pickDirectory: () => Promise<T>): Promise<T | undefined> {
  try {
    return await pickDirectory();
  } catch (error) {
    const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
    if (code === 'ERR_PICKER_CANCELLED' || code === 'ERR_FILE_PICKING_CANCELLED') return;
    // Release builds can obfuscate the native class name Expo uses for its error code.
    if (typeof message === 'string' && /\b(?:the file picker|file picking) was cancell?ed by the user\.?\s*$/i.test(message)) return;
    throw error;
  }
}
