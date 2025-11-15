
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { FunctionDeclaration, Type } from '@google/genai';
import { useLiveSession } from '../hooks/useLiveSession';
import { editImageWithPrompt } from '../services/geminiService';
import { BackIcon, ImageIcon, MicIcon, StopIcon } from './Icons';
import Spinner from './Spinner';
import { blobToBase64 } from '../utils/audioUtils';
import type { Transcript } from '../types';

interface ImageEditorProps {
  onBack: () => void;
}

const editImageFunctionDeclaration: FunctionDeclaration = {
  name: 'editImage',
  parameters: {
    type: Type.OBJECT,
    description: 'Edits the currently displayed image based on a user\'s spoken command. Use this to apply filters, add or remove objects, or change the artistic style.',
    properties: {
      prompt: {
        type: Type.STRING,
        description: 'A detailed description of the edit to perform. For example: "make the sky look like a van gogh painting" or "add a small, happy dog in the foreground".',
      },
    },
    required: ['prompt'],
  },
};

const ImageEditor: React.FC<ImageEditorProps> = ({ onBack }) => {
  const [image, setImage] = useState<{ url: string; data: string; mimeType: string; } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const chatContainer = document.getElementById('image-editor-chat-container');
    if (chatContainer) {
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }
  }, [transcripts]);

  const onToolCallRef = useRef<(functionCalls: any[]) => void>();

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

  // Fix: Block-scoped variable 'sendToolResponse' used before its declaration.
  // The useLiveSession hook is called before handleToolCall is defined.
  // A ref is used to break the circular dependency where useLiveSession needs handleToolCall,
  // and handleToolCall needs sendToolResponse from useLiveSession.
  const { isConnected, startSession, stopSession, sendToolResponse } = useLiveSession({
    onTranscriptionUpdate: handleTranscriptionUpdate,
    onTurnComplete: handleTurnComplete,
    onToolCall: (functionCalls) => onToolCallRef.current?.(functionCalls),
    onError: setError,
  });

  const handleToolCall = useCallback(async (functionCalls: any[]) => {
    if (!image) return;

    for (const fc of functionCalls) {
      if (fc.name === 'editImage' && fc.args.prompt) {
        const editPrompt = fc.args.prompt;
        
        setTranscripts(prev => [...prev.map(t => ({...t, isFinal: true})), {
            id: `system-${fc.id}`, 
            sender: 'system', 
            text: `Applying edit: "${editPrompt}"`, 
            isFinal: true
        }]);
        
        setIsLoading(true);
        setError(null);

        try {
          const newImageData = await editImageWithPrompt(image.data, image.mimeType, editPrompt);
          const newMimeType = image.mimeType;
          setImage({
            url: `data:${newMimeType};base64,${newImageData}`,
            data: newImageData,
            mimeType: newMimeType
          });

          sendToolResponse({
            functionResponses: [{
              id : fc.id,
              name: fc.name,
              response: { result: "The image was successfully edited. Please describe the result to the user and ask for the next command." },
            }]
          });
        } catch (e) {
          const err = e as Error;
          const errorMessage = err.message || 'Failed to edit image.';
          setError(errorMessage);
          setTranscripts(prev => [...prev, {
            id: `system-error-${fc.id}`, 
            sender: 'system', 
            text: `Error: ${errorMessage}`, 
            isFinal: true
          }]);
          sendToolResponse({
             functionResponses: [{
                id: fc.id,
                name: fc.name,
                response: { error: errorMessage },
            }]
          });
        } finally {
          setIsLoading(false);
        }
      }
    }
  }, [image, sendToolResponse]);

  useEffect(() => {
    onToolCallRef.current = handleToolCall;
  }, [handleToolCall]);

  const handleStartSession = () => {
    setError(null);
    startSession({ tools: [{ functionDeclarations: [editImageFunctionDeclaration] }] });
  };
  
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setError("Please select an image file.");
        return;
      }
      setError(null);
      setTranscripts([]);
      setIsLoading(true);
      const url = URL.createObjectURL(file);
      const data = await blobToBase64(file);
      setImage({ url, data, mimeType: file.type });
      setIsLoading(false);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="bg-gray-900 text-white w-full max-w-6xl mx-auto h-full flex flex-col p-4 md:p-6 rounded-lg shadow-2xl">
      <header className="flex items-center justify-between pb-4 border-b border-gray-700">
        <button onClick={onBack} className="p-2 rounded-full hover:bg-gray-700 transition-colors">
          <BackIcon className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold">Conversational Image Editor</h1>
        <div className="w-10"></div>
      </header>

      <div className="flex-grow my-4 grid md:grid-cols-2 gap-6 min-h-0">
        <div className="w-full h-full border-2 border-dashed border-gray-600 rounded-lg flex items-center justify-center bg-gray-800/50 relative overflow-hidden min-h-[300px] md:min-h-0">
          {isLoading && (
            <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center z-10">
              <Spinner className="w-16 h-16" />
            </div>
          )}
          {image ? (
            <img src={image.url} alt="Editable" className="max-w-full max-h-full object-contain" />
          ) : (
            <div className="text-center text-gray-400 p-4">
              <ImageIcon className="w-24 h-24 mx-auto mb-4" />
              <p className="mb-2">Upload an image to start a conversation.</p>
              <button onClick={triggerFileInput} className="px-4 py-2 bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors">
                Select Image
              </button>
              <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" />
            </div>
          )}
        </div>

        <div className="flex flex-col bg-gray-800 rounded-lg overflow-hidden min-h-[400px] md:min-h-0">
          <main id="image-editor-chat-container" className="flex-grow p-4 overflow-y-auto space-y-6">
            {transcripts.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-gray-400 text-center">
                    <p>{image ? "Press the microphone to begin editing." : "Your conversation will appear here."}</p>
                </div>
            )}
            {transcripts.map((t) => {
              if (t.sender === 'system') {
                return (
                  <div key={t.id} className="text-center text-sm text-gray-400 italic">
                    <p>{t.text}</p>
                  </div>
                )
              }
              return (
                <div key={t.id} className={`flex items-start gap-3 ${t.sender === 'user' ? 'justify-end' : ''}`}>
                  {t.sender === 'model' && <div className="w-8 h-8 rounded-full bg-indigo-500 flex-shrink-0 mt-1" />}
                  <div className={`max-w-md p-3 rounded-xl ${t.sender === 'user' ? 'bg-blue-600' : 'bg-gray-700'}`}>
                    <p className={t.isFinal ? '' : 'opacity-70'}>{t.text}</p>
                  </div>
                </div>
              )
            })}
          </main>
          <footer className="flex flex-col items-center justify-center p-4 border-t border-gray-700">
            {error && <div className="w-full bg-red-500/20 text-red-300 p-2 mb-3 rounded-lg z-20 text-center text-sm">{error}</div>}
            <button
              onClick={isConnected ? stopSession : handleStartSession}
              disabled={!image || isLoading}
              className={`w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed ${isConnected ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-blue-600 hover:bg-blue-700'}`}
            >
              {isConnected ? <StopIcon className="w-8 h-8" /> : <MicIcon className="w-8 h-8" />}
            </button>
            <p className="mt-2 text-xs text-gray-400">
              {isConnected ? 'Listening...' : (image ? 'Tap to speak' : 'Upload an image first')}
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
};

export default ImageEditor;