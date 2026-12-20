import { packager } from '@electron/packager';
const [, , dir, arch, out] = process.argv;
await packager({ dir, arch, platform: 'darwin', name: 'Czujka', out, overwrite: true, asar: true, prune: false, quiet: true, icon: 'build/icon.icns', electronVersion: (await import('electron/package.json', { with: { type: 'json' } })).default.version,
  appBundleId: 'pl.czujka.app', appCategoryType: 'public.app-category.productivity', appCopyright: 'Czujka',
  extendInfo: { CFBundleDevelopmentRegion: 'pl', LSAppNapIsDisabled: true, NSAppSleepDisabled: true, NSHumanReadableCopyright: 'Czujka' } });
