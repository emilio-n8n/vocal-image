
import { useState, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Blob } from '@google/genai';
import { encode, decode, decodeAudioData } from '../utils/audioUtils';
import type { Transcript } from '../types';

if (!process.env.API_KEY) {
  throw new Error("API_KEY environment variable is not set.");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const BUFFER_SIZE = 4096;

type SessionCallbacks = {
  onTranscriptionUpdate?: (transcript: Transcript) => void;
  onTurnComplete?: (fullTranscription: string) => void;
  onToolCall?: (toolCalls: any[]) => void;
  onError?: (error: string) => void;
};

interface StartSessionOptions {
    tools?: any;
}

export const useLiveSession = ({ onTranscriptionUpdate, onTurnComplete, onToolCall, onError }: SessionCallbacks) => {
  const [isConnected, setIsConnected] = useState(false);
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const playbackSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);

  const currentInputTranscription = useRef('');
  const currentOutputTranscription = useRef('');

  const sendToolResponse = useCallback(async (response: any) => {
    if (sessionPromiseRef.current) {
      try {
        const session = await sessionPromiseRef.current;
        session.sendToolResponse(response);
      } catch (e) {
        console.error("Error sending tool response:", e);
      }
    }
  }, []);

  const stopSession = useCallback(async () => {
    if (sessionPromiseRef.current) {
        try {
            const session = await sessionPromiseRef.current;
            session.close();
        } catch(e) {
            console.error("Error closing session:", e);
        }
    }
    
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (mediaStreamSourceRef.current) {
        mediaStreamSourceRef.current.disconnect();
        mediaStreamSourceRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    if(inputAudioContextRef.current && inputAudioContextRef.current.state !== 'closed') {
        await inputAudioContextRef.current.close();
    }
    if(outputAudioContextRef.current && outputAudioContextRef.current.state !== 'closed') {
        playbackSourcesRef.current.forEach(source => source.stop());
        playbackSourcesRef.current.clear();
        await outputAudioContextRef.current.close();
    }

    sessionPromiseRef.current = null;
    setIsConnected(false);
  }, []);

  const startSession = useCallback(async (options?: StartSessionOptions) => {
    if (isConnected) return;
    
    try {
      mediaStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: INPUT_SAMPLE_RATE });
      outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: OUTPUT_SAMPLE_RATE });
      
      nextStartTimeRef.current = 0;
      currentInputTranscription.current = '';
      currentOutputTranscription.current = '';

      sessionPromiseRef.current = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        callbacks: {
          onopen: () => {
            setIsConnected(true);
            mediaStreamSourceRef.current = inputAudioContextRef.current!.createMediaStreamSource(mediaStreamRef.current!);
            scriptProcessorRef.current = inputAudioContextRef.current!.createScriptProcessor(BUFFER_SIZE, 1, 1);
            
            scriptProcessorRef.current.onaudioprocess = (audioProcessingEvent) => {
              const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
              const pcmBlob: Blob = {
                data: encode(new Uint8Array(new Int16Array(inputData.map(x => x * 32768)).buffer)),
                mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
              };
              if (sessionPromiseRef.current) {
                sessionPromiseRef.current.then((session) => {
                  session.sendRealtimeInput({ media: pcmBlob });
                });
              }
            };
            
            mediaStreamSourceRef.current.connect(scriptProcessorRef.current);
            scriptProcessorRef.current.connect(inputAudioContextRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.inputTranscription) {
              const { text, isFinal } = message.serverContent.inputTranscription;
              currentInputTranscription.current += text;
               if (onTranscriptionUpdate) {
                onTranscriptionUpdate({ id: 'user_turn', sender: 'user', text: currentInputTranscription.current, isFinal });
               }
            }
            if (message.serverContent?.outputTranscription) {
              const { text, isFinal } = message.serverContent.outputTranscription;
              currentOutputTranscription.current += text;
               if (onTranscriptionUpdate) {
                 onTranscriptionUpdate({ id: 'model_turn', sender: 'model', text: currentOutputTranscription.current, isFinal });
               }
            }
            if(message.serverContent?.turnComplete) {
              if (onTurnComplete && currentInputTranscription.current.trim()) {
                onTurnComplete(currentInputTranscription.current.trim());
              }
              currentInputTranscription.current = '';
              currentOutputTranscription.current = '';
            }
            
            if (message.toolCall) {
              if (onToolCall) onToolCall(message.toolCall.functionCalls);
            }

            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData && outputAudioContextRef.current) {
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputAudioContextRef.current.currentTime);
              const audioBuffer = await decodeAudioData(decode(audioData), outputAudioContextRef.current, OUTPUT_SAMPLE_RATE, 1);
              const source = outputAudioContextRef.current.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outputAudioContextRef.current.destination);
              source.addEventListener('ended', () => {
                playbackSourcesRef.current.delete(source);
              });
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += audioBuffer.duration;
              playbackSourcesRef.current.add(source);
            }

            if (message.serverContent?.interrupted) {
                playbackSourcesRef.current.forEach(source => source.stop());
                playbackSourcesRef.current.clear();
                nextStartTimeRef.current = 0;
            }
          },
          onerror: (e: ErrorEvent) => {
            console.error('Session error:', e);
            if (onError) onError(e.message || 'An unknown error occurred.');
            stopSession();
          },
          onclose: () => {
            stopSession();
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          tools: options?.tools,
        },
      });

    } catch (err) {
      console.error('Failed to start session:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to get microphone permissions.';
      if (onError) onError(errorMessage);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, stopSession, onError, onTurnComplete, onTranscriptionUpdate, onToolCall]);
  
  return { isConnected, startSession, stopSession, sendToolResponse };
};