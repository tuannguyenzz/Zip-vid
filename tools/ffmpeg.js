// Tìm FFmpeg: biến FFMPEG, trong PATH, hoặc bản cài bằng winget.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

let found;
export function ffmpeg() {
  if (found) return found;
  if (process.env.FFMPEG) return (found = process.env.FFMPEG);
  if (spawnSync('ffmpeg', ['-version']).status === 0) return (found = 'ffmpeg');
  const packages = path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages');
  for (const d of process.env.LOCALAPPDATA && fs.existsSync(packages) ? fs.readdirSync(packages) : []) {
    if (!/FFmpeg/i.test(d)) continue;
    for (const v of fs.readdirSync(path.join(packages, d))) {
      const exe = path.join(packages, d, v, 'bin/ffmpeg.exe');
      if (fs.existsSync(exe)) return (found = exe);
    }
  }
  throw new Error('Không thấy FFmpeg. Cài bằng: winget install Gyan.FFmpeg');
}
export const ffprobe = () => ffmpeg().replace(/ffmpeg(\.exe)?$/, 'ffprobe$1');

// Chạy FFmpeg tới khi xong, lỗi thì ném ra kèm lời của nó. Trả { stdout, stderr }.
export function runFfmpeg(args, exe = ffmpeg()) {
  const r = spawnSync(exe, args, { maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`ffmpeg lỗi ${r.status}: ${r.stderr.toString().trim()}`);
  return { stdout: r.stdout, stderr: r.stderr.toString() };
}
