
export enum AppView {
  Home = 'HOME',
  VoiceChat = 'VOICE_CHAT',
  ImageEditor = 'IMAGE_EDITOR'
}

export interface Transcript {
  id: string;
  sender: 'user' | 'model' | 'system';
  text: string;
  isFinal: boolean;
}