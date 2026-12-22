import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Send,
  X,
  Bot,
  User,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';

interface ChatMsg {
  sender: 'bot' | 'user';
  text: string;
  time: string;
}

export const TelegramBotModal: React.FC = () => {
  const { isTelegramModalOpen, setIsTelegramModalOpen, addTelegramLead, settings } = useApp();

  const [step, setStep] = useState<number>(0);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    serviceRequired: 'Prefabrication (Porta Cabin / Office)',
    location: '',
    budget: '',
  });

  const [inputVal, setInputVal] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      sender: 'bot',
      text: `👋 Namaste! Welcome to the KlickKar Enquiry Assistant. Share your project details and we will save your enquiry for the team to review.`,
      time: 'Just now',
    },
    {
      sender: 'bot',
      text: 'To get started, please tell me your full name.',
      time: 'Just now',
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submissionInFlightRef = useRef(false);
  const interactionGenerationRef = useRef(0);

  const cancelPendingUiWork = () => {
    interactionGenerationRef.current += 1;
    if (pendingTimeoutRef.current !== null) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => () => {
    interactionGenerationRef.current += 1;
    if (pendingTimeoutRef.current !== null) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
  }, []);

  if (!isTelegramModalOpen) return null;

  const getTime = () =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const handleSend = async () => {
    if (!inputVal.trim() || isSubmitting || submissionInFlightRef.current || step >= 5 || pendingTimeoutRef.current !== null) return;
    const interactionGeneration = interactionGenerationRef.current;
    const userText = inputVal.trim();
    setInputVal('');
    setMessages((prev) => [...prev, { sender: 'user', text: userText, time: getTime() }]);
    if (step === 4) setIsSubmitting(true);

    pendingTimeoutRef.current = setTimeout(async () => {
      pendingTimeoutRef.current = null;
      if (interactionGeneration !== interactionGenerationRef.current) return;
      if (step === 0) {
        setFormData((prev) => ({ ...prev, name: userText }));
        setMessages((prev) => [...prev, { sender: 'bot', text: `Pleasure to connect with you, ${userText}! What is your 10-digit mobile number?`, time: getTime() }]);
        setStep(1);
      } else if (step === 1) {
        const phone = userText.replace(/[\s()-]/g, '').replace(/^\+91/, '');
        if (!/^[6-9]\d{9}$/.test(phone)) {
          setMessages((prev) => [...prev, { sender: 'bot', text: 'Please enter a valid 10-digit Indian mobile number.', time: getTime() }]);
          return;
        }
        setFormData((prev) => ({ ...prev, phone: userText }));
        setMessages((prev) => [...prev, { sender: 'bot', text: `Which service do you require?\n• Prefabrication (Porta Cabin)\n• Fabrication (Gates/Railings/Sheds)\n• Smart Automation\n• Security / CCTV\n• Renovation / Civil`, time: getTime() }]);
        setStep(2);
      } else if (step === 2) {
        setFormData((prev) => ({ ...prev, serviceRequired: userText }));
        setMessages((prev) => [...prev, { sender: 'bot', text: 'What is your site or project location?', time: getTime() }]);
        setStep(3);
      } else if (step === 3) {
        setFormData((prev) => ({ ...prev, location: userText }));
        setMessages((prev) => [...prev, { sender: 'bot', text: 'What is your approximate planned budget range? You can also enter “Flexible”.', time: getTime() }]);
        setStep(4);
      } else if (step === 4) {
        const finalData = { ...formData, budget: userText };
        try {
          submissionInFlightRef.current = true;
          const lead = await addTelegramLead({
            name: finalData.name,
            phone: finalData.phone,
            serviceRequired: finalData.serviceRequired,
            location: finalData.location,
            budget: finalData.budget,
            initialMessage: `Website enquiry assistant submission. Service: ${finalData.serviceRequired}. Customer-provided budget: ${finalData.budget}.`,
          });
          if (interactionGeneration !== interactionGenerationRef.current) return;
          setFormData(finalData);
          setMessages((prev) => [...prev, { sender: 'bot', text: `Thank you, ${finalData.name}! Your enquiry has been saved for the KlickKar team. Reference: KK-ENQ-${lead.id.slice(0, 8).toUpperCase()}. This is not a confirmed booking. No Telegram message was sent.`, time: getTime() }]);
          setStep(5);
        } catch (error) {
          if (interactionGeneration !== interactionGenerationRef.current) return;
          setInputVal(userText);
          setMessages((prev) => [...prev, { sender: 'bot', text: error instanceof Error ? error.message : 'Unable to save your enquiry. Please try again.', time: getTime() }]);
        } finally {
          submissionInFlightRef.current = false;
          setIsSubmitting(false);
        }
      }
    }, 600);
  };

  const handleReset = () => {
    cancelPendingUiWork();
    setIsSubmitting(false);
    setStep(0);
    setFormData({
      name: '',
      phone: '',
      serviceRequired: 'Prefabrication (Porta Cabin / Office)',
      location: '',
      budget: '',
    });
    setMessages([
      {
        sender: 'bot',
        text: `👋 Welcome back! Let's start fresh. What is your Full Name?`,
        time: getTime(),
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[600px] animate-in fade-in zoom-in-95 duration-200">
        {/* In-site enquiry assistant preview */}
        <div className="bg-[#229ED9] text-white p-4 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center border border-white/30">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">KlickKar Enquiry Assistant</h3>
                <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-mono">
                  Website Form
                </span>
              </div>
              <p className="text-xs text-sky-100 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse"></span>
                <span>Website enquiry • Saved on submit</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleReset}
              disabled={isSubmitting}
              className="p-1.5 text-sky-100 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Reset Chat"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                cancelPendingUiWork();
                if (!submissionInFlightRef.current) setIsSubmitting(false);
                setIsTelegramModalOpen(false);
              }}
              className="p-1.5 text-sky-100 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Preview conversation */}
        <div className="flex-1 bg-slate-950/60 p-4 overflow-y-auto space-y-3 font-sans">
          <div className="text-center my-1">
            <span className="text-[10px] bg-slate-800 text-slate-400 px-3 py-1 rounded-full border border-slate-700">
              Website enquiry • No Telegram message is sent
            </span>
          </div>

          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 ${
                m.sender === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.sender === 'bot' && (
                <div className="w-7 h-7 rounded-full bg-sky-600/30 border border-sky-500/40 flex items-center justify-center shrink-0 mt-1">
                  <Bot className="w-4 h-4 text-sky-400" />
                </div>
              )}
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed shadow-sm ${
                  m.sender === 'user'
                    ? 'bg-[#2AABEE] text-white rounded-tr-xs'
                    : 'bg-slate-800 text-slate-100 border border-slate-700 rounded-tl-xs'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                <div
                  className={`text-[10px] mt-1 text-right ${
                    m.sender === 'user' ? 'text-sky-100' : 'text-slate-400'
                  }`}
                >
                  {m.time}
                </div>
              </div>
              {m.sender === 'user' && (
                <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mt-1">
                  <User className="w-4 h-4 text-white" />
                </div>
              )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Suggestion Pills when selecting service */}
        {step === 2 && (
          <div className="bg-slate-900 border-t border-slate-800 p-2 flex flex-wrap gap-1.5">
            {[
              'Prefabrication (Porta Cabin)',
              'Heavy MS/SS Gate Fabrication',
              'Smart Automatic Boom Barrier',
              'CCTV & Surveillance System',
              'Factory Tin Shed Roofing',
              'Civil Renovation Work',
            ].map((srv, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setInputVal(srv);
                }}
                className="text-xs bg-slate-800 hover:bg-sky-900 text-sky-300 hover:text-white px-2.5 py-1 rounded border border-slate-700 transition-all cursor-pointer"
              >
                {srv}
              </button>
            ))}
          </div>
        )}

        {/* Input Bar */}
        <div className="bg-slate-900 p-3 border-t border-slate-800 flex items-center gap-2">
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            placeholder={
              step === 0
                ? 'Enter your full name...'
                : step === 1
                ? 'Enter phone number (e.g. 96546 10640)...'
                : step === 2
                ? 'Select or type service needed...'
                : step === 3
                ? 'Enter site location (e.g. Noida Sector 62)...'
                : step === 4
                ? 'Enter budget range (e.g. ₹2.5 Lakhs)...'
                : 'Enquiry saved. Reset to start again...'
            }
            className="flex-1 bg-slate-800 text-white text-xs sm:text-sm border border-slate-700 rounded-xl px-4 py-2.5 focus:outline-hidden focus:border-[#229ED9] placeholder:text-slate-500"
          />
          <button
            onClick={handleSend}
            disabled={!inputVal.trim() || isSubmitting || step >= 5}
            className="bg-[#229ED9] hover:bg-[#1E88E5] disabled:opacity-40 text-white p-2.5 rounded-xl transition-all cursor-pointer shadow-sm"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>

        {/* Preview status and optional public Telegram link */}
        <div className="bg-slate-950 px-4 py-2 text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-800">
          <span>
            <span>Enquiries are saved to the admin lead desk; Telegram delivery is not connected.</span>
          </span>
          <a
            href={`https://t.me/${settings.telegram.botUsername}`}
            target="_blank"
            rel="noreferrer"
            className="text-sky-400 hover:underline flex items-center gap-1 font-semibold"
          >
            <span>Open configured public Telegram bot</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
