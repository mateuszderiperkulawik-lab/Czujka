// Zapis na dysku w zwykłych plikach JSON. Zapis jest atomowy, a poprzednia wersja zostaje jako kopia.
import fs from 'node:fs';
import path from 'node:path';

export class JsonFile {
  constructor(file, fallback) {
    this.file = file; this.timer = null; this.data = structuredClone(fallback);
    for (const f of [file, file + '.bak']) {
      try { const raw = fs.readFileSync(f, 'utf8'), d = JSON.parse(raw); if (d && typeof d === 'object') { this.data = Array.isArray(fallback) ? d : { ...structuredClone(fallback), ...d }; this.good = raw; break; } } catch { /* brak pliku albo uszkodzony: próbujemy kopii */ }
    }
  }
  // save(false): od razu, save(): za chwilę, save(60000): przy okazji, najpóźniej po tym czasie.
  save(delay = 800) {
    if (delay === false) return this.flush();
    const at = Date.now() + delay;
    if (this.timer && this.due <= at) return;
    clearTimeout(this.timer); this.due = at;
    this.timer = setTimeout(() => this.flush(), delay);
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    // Antywirus potrafi na chwilę zablokować plik. Wtedy próbujemy ponownie, zamiast zatrzymywać aplikację.
    try { this.write(); this.error = ''; } catch (e) { this.error = String(e.message); console.error('Zapis nieudany:', e.message); this.save(15000); }
  }
  write() {
    const tmp = this.file + '.tmp';
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const raw = JSON.stringify(this.data);
    fs.writeFileSync(tmp, raw, { mode: 0o600 });
    // Kopię piszemy z ostatniej dobrej wersji w pamięci, żeby nie skopiować uszkodzonego pliku.
    try { if (this.good && this.good !== raw && Date.now() - (this.bakAt ?? 0) > 3600e3) { this.bakAt = Date.now(); fs.writeFileSync(this.file + '.bak', this.good, { mode: 0o600 }); } } catch { /* kopia jest dodatkiem */ }
    fs.renameSync(tmp, this.file);
    this.good = raw;
  }
}
