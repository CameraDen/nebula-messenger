export interface UserSettings {
  theme: 'dark' | 'light' | 'ocean';
  compact: boolean;
  enterToSend: boolean;
  showPresence: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

export const defaultSettings: UserSettings = {
  theme: 'dark',
  compact: false,
  enterToSend: true,
  showPresence: true,
  fontSize: 'medium',
};
