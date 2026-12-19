import { describe, expect, it } from 'vitest';
import { type BuildFacts, UPDATE_BUILD_ENV, updatableBuild } from '../../src/update/build.js';

const windows: BuildFacts = {
  packaged: true,
  platform: 'win32',
  arch: 'x64',
  execDir: 'C:\\Games\\ON',
  env: {},
};

describe('updatableBuild', () => {
  it('updates an installed Windows copy with the installer', () => {
    expect(updatableBuild(windows)).toEqual({
      kind: 'installer',
      target: { platform: 'windows', arch: 'x64', kind: 'installer' },
      installDir: 'C:\\Games\\ON',
    });
  });

  it('leaves the portable exe alone', () => {
    expect(
      updatableBuild({ ...windows, env: { PORTABLE_EXECUTABLE_FILE: 'C:\\ON-portable.exe' } }),
    ).toBeNull();
  });

  it('updates a Linux build only as the AppImage it runs from', () => {
    const linux: BuildFacts = { ...windows, platform: 'linux', execDir: '/tmp/.mount_ON' };
    const image = { APPIMAGE: '/home/p/ON.AppImage', APPDIR: '/tmp/.mount_ON' };
    expect(updatableBuild(linux)).toBeNull();
    expect(updatableBuild({ ...linux, env: { ...image, APPIMAGE: 'ON.AppImage' } })).toBeNull();
    expect(updatableBuild({ ...linux, env: image })).toMatchObject({
      kind: 'appimage',
      imageFile: '/home/p/ON.AppImage',
    });
    // Started by another program's AppImage, whose variables it inherited.
    expect(updatableBuild({ ...linux, execDir: '/opt/open-northland', env: image })).toBeNull();
    expect(updatableBuild({ ...linux, env: { APPIMAGE: image.APPIMAGE } })).toBeNull();
  });

  it('never updates macOS or an unpackaged shell', () => {
    expect(updatableBuild({ ...windows, platform: 'darwin' })).toBeNull();
    expect(updatableBuild({ ...windows, packaged: false })).toBeNull();
  });

  it('dresses only an unpackaged shell as an installed build', () => {
    const dressed = { [UPDATE_BUILD_ENV]: 'installer' };
    expect(updatableBuild({ ...windows, platform: 'darwin', packaged: false, env: dressed })?.kind).toBe(
      'installer',
    );
    expect(updatableBuild({ ...windows, platform: 'darwin', env: dressed })).toBeNull();
  });
});
