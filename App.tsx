
import React, { useState } from 'react';
import { AppView } from './types';
import VoiceChat from './components/VoiceChat';
import ImageEditor from './components/ImageEditor';
import { ImageIcon, VoiceIcon } from './components/Icons';

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.Home);

  const renderView = () => {
    switch (view) {
      case AppView.VoiceChat:
        return <VoiceChat onBack={() => setView(AppView.Home)} />;
      case AppView.ImageEditor:
        return <ImageEditor onBack={() => setView(AppView.Home)} />;
      case AppView.Home:
      default:
        return <HomeScreen onSelectView={setView} />;
    }
  };

  return (
    <div className="bg-gray-900 min-h-screen flex items-center justify-center font-sans">
      <div className="w-full h-screen max-h-[900px] aspect-[9/16] md:aspect-auto md:h-auto md:w-auto">
         {renderView()}
      </div>
    </div>
  );
};

interface HomeScreenProps {
  onSelectView: (view: AppView) => void;
}

const HomeScreen: React.FC<HomeScreenProps> = ({ onSelectView }) => {
  return (
    <div className="bg-gray-900 text-white w-full max-w-md mx-auto h-full flex flex-col items-center justify-center p-8 rounded-lg shadow-2xl">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-indigo-600">
          Gemini Multimodal AI
        </h1>
        <p className="mt-4 text-gray-300">
          Experience the power of voice. Choose an activity to begin.
        </p>
      </div>

      <div className="mt-12 w-full space-y-6">
        <FeatureCard
          icon={<VoiceIcon className="w-10 h-10 text-blue-400" />}
          title="Conversational AI"
          description="Have a real-time voice conversation with Gemini."
          onClick={() => onSelectView(AppView.VoiceChat)}
        />
        <FeatureCard
          icon={<ImageIcon className="w-10 h-10 text-green-400" />}
          title="Voice Image Editor"
          description="Upload and edit images using simple voice commands."
          onClick={() => onSelectView(AppView.ImageEditor)}
        />
      </div>
      <footer className="mt-12 text-center text-gray-500 text-sm">
        <p>Powered by Gemini 2.5</p>
      </footer>
    </div>
  );
};

interface FeatureCardProps {
    icon: React.ReactNode;
    title: string;
    description: string;
    onClick: () => void;
}

const FeatureCard: React.FC<FeatureCardProps> = ({ icon, title, description, onClick }) => {
    return (
        <button onClick={onClick} className="w-full p-6 bg-gray-800 rounded-lg shadow-lg hover:bg-gray-700 hover:scale-105 transition-all duration-300 flex items-center space-x-6 text-left">
            <div className="flex-shrink-0">
                {icon}
            </div>
            <div>
                <h3 className="text-lg font-semibold text-white">{title}</h3>
                <p className="text-gray-400 mt-1">{description}</p>
            </div>
        </button>
    )
}

export default App;
