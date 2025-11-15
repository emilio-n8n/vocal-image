
import React, { useState, useCallback, useEffect } from 'react';
import { useLiveSession } from '../hooks/useLiveSession';
import { BackIcon, MicIcon, StopIcon } from './Icons';
import type { Transcript } from '../types';

interface VoiceChatProps {
  onBack: () => void;
}

const VoiceChat: React.FC<VoiceChatProps> = ({ onBack }) => {
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleTranscriptionUpdate = useCallback((newTranscript: Transcript) => {
    setTranscripts(prev => {
        const existingIndex = prev.findIndex(t => t.sender === newTranscript.sender && !t.isFinal);
        if (existingIndex !== -1) {
            const updated = [...prev];
            updated[existingIndex] = newTranscript;
            return updated;
        }
        if(newTranscript.text.trim()) {
            return [...prev, { ...newTranscript, id: `${newTranscript.sender}-${Date.now()}` }];
        }
        return prev;
    });
  }, []);

  const handleTurnComplete = useCallback(() => {
    setTranscripts(prev => prev.map(t => ({ ...t, isFinal: true })));
  }, []);

  const { isConnected, startSession, stopSession } = useLiveSession({
      onTranscriptionUpdate: handleTranscriptionUpdate,
      onTurnComplete: handleTurnComplete,
      onError: setError,
  });

  useEffect(() => {
    const chatContainer = document.getElementById('chat-container');
    if (chatContainer) {
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }
  }, [transcripts]);
  
  return (
    <div className="bg-gray-900 text-white w-full max-w-2xl mx-auto h-full flex flex-col p-4 md:p-6 rounded-lg shadow-2xl">
      <header className="flex items-center justify-between pb-4 border-b border-gray-700">
        <button onClick={onBack} className="p-2 rounded-full hover:bg-gray-700 transition-colors">
          <BackIcon className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold">Gemini Voice Chat</h1>
        <div className="w-10"></div>
      </header>
      
      {error && <div className="bg-red-500/20 text-red-300 p-3 my-4 rounded-lg">{error}</div>}

      <main id="chat-container" className="flex-grow my-4 overflow-y-auto pr-2">
        {transcripts.length === 0 && !isConnected && (
            <div className="flex flex-col items-center justify-center h-full text-gray-400">
                <MicIcon className="w-16 h-16 mb-4"/>
                <p>Press the microphone to start the conversation.</p>
            </div>
        )}
        <div className="space-y-6">
          {transcripts.map((t) => (
            <div key={t.id} className={`flex items-start gap-3 ${t.sender === 'user' ? 'justify-end' : ''}`}>
              {t.sender === 'model' && <div className="w-8 h-8 rounded-full bg-indigo-500 flex-shrink-0 mt-1" />}
              <div className={`max-w-md p-3 rounded-xl ${t.sender === 'user' ? 'bg-blue-600' : 'bg-gray-700'}`}>
                <p className={t.isFinal ? '' : 'opacity-70'}>{t.text}</p>
              </div>
            </div>
          ))}
        </div>
      </main>

      <footer className="flex flex-col items-center justify-center pt-4 border-t border-gray-700">
        <button
          onClick={isConnected ? stopSession : startSession}
          className={`w-20 h-20 rounded-full flex items-center justify-center transition-all duration-300 ${isConnected ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-blue-600 hover:bg-blue-700'}`}
        >
          {isConnected ? <StopIcon className="w-10 h-10" /> : <MicIcon className="w-10 h-10" />}
        </button>
        <p className="mt-3 text-sm text-gray-400">{isConnected ? 'Listening...' : 'Tap to speak'}</p>
      </footer>
    </div>
  );
};

export default VoiceChat;
