import { contextBridge, ipcRenderer } from 'electron';
import {
  UPDATE_ACT_CHANNEL,
  UPDATE_SCREEN_CHANGED_CHANNEL,
  UPDATE_SCREEN_CHANNEL,
} from './update/channels.js';
import type { UpdateAction, UpdateScreen } from './update/screen.js';

/** The update window's whole reach into the shell: read the screen to draw, name the button pressed. */
export interface UpdateWindowBridge {
  screen(): Promise<UpdateScreen | null>;
  onScreen(listener: (screen: UpdateScreen) => void): void;
  act(action: UpdateAction): void;
}

const bridge: UpdateWindowBridge = {
  screen: () => ipcRenderer.invoke(UPDATE_SCREEN_CHANNEL),
  onScreen: (listener) => {
    ipcRenderer.on(UPDATE_SCREEN_CHANGED_CHANNEL, (_event, screen: UpdateScreen) => listener(screen));
  },
  act: (action) => ipcRenderer.send(UPDATE_ACT_CHANNEL, action),
};

contextBridge.exposeInMainWorld('updateWindow', bridge);
