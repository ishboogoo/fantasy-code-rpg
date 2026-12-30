// Fixture commands run through cmd.exe on Windows and /bin/sh elsewhere.
const node = `"${process.execPath}"`;
export const passCheck = `${node} -e "process.exit(0)"`;
export const failCheck = `${node} -e "process.exit(1)"`;

export function fileCheck(file: string): string {
  return `${node} -e "process.exit(require('node:fs').statSync(process.argv[1], {throwIfNoEntry:false})?.isFile() ? 0 : 1)" "${file}"`;
}

export function containsCheck(file: string, text: string): string {
  return `${node} -e "process.exit(require('node:fs').readFileSync(process.argv[1], 'utf8').includes(process.argv[2]) ? 0 : 1)" "${file}" "${text}"`;
}
