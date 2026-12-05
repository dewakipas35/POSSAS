import React, { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Bot, User, RotateCcw } from 'lucide-react';
import api from '../api';
import { useSettings } from '../SettingsContext';

const ChatbotWidget = () => {
    const { settings } = useSettings();
    const storeName = settings?.store_name || 'POS';

    const getGreeting = (name) => {
        if (name && name !== 'POS') {
            return `Halo! Saya asisten cerdas **${name}**. Ada yang bisa saya bantu seputar operasional toko, transaksi kasir, stok barang, atau laporan keuangan hari ini?`;
        }
        return 'Halo! Saya asisten cerdas POS Anda. Ada yang bisa saya bantu seputar operasional toko, transaksi kasir, stok barang, atau laporan keuangan hari ini?';
    };

    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState([
        { sender: 'bot', text: getGreeting(storeName) }
    ]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef(null);

    // Update greeting whenever storeName changes if chat hasn't started
    useEffect(() => {
        setMessages((prev) => {
            if (prev.length <= 1) {
                return [{ sender: 'bot', text: getGreeting(storeName) }];
            }
            return prev;
        });
    }, [storeName]);

    const handleResetChat = () => {
        setMessages([{ sender: 'bot', text: getGreeting(storeName) }]);
    };

    // Helper untuk mengubah markdown sederhana (**tebal**, *miring*) menjadi HTML
    const formatMessage = (text) => {
        if (!text) return { __html: '' };
        let safeText = text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
        safeText = safeText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        safeText = safeText.replace(/\*(.*?)\*/g, '<em>$1</em>');
        return { __html: safeText };
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!input.trim()) return;

        const userMessage = { sender: 'user', text: input };
        
        // Siapkan riwayat chat untuk dikirim (kecuali pesan sapaan awal indeks ke-0)
        const historyToSend = messages
            .filter((_, idx) => idx > 0)
            .map(m => ({
                role: m.sender === 'user' ? 'user' : 'model',
                text: m.text
            }));

        setMessages((prev) => [...prev, userMessage]);
        setInput('');
        setIsLoading(true);

        try {
            const response = await api.post('/chatbot', { 
                message: userMessage.text,
                history: historyToSend
            });
            const botMessage = { sender: 'bot', text: response.data.reply };
            setMessages((prev) => [...prev, botMessage]);
        } catch (error) {
            console.error('Chatbot error:', error);
            setMessages((prev) => [...prev, { sender: 'bot', text: 'Mohon maaf, saat ini asisten sedang memproses banyak permintaan atau koneksi terputus. Silakan coba tanyakan kembali ya! 🙏' }]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 9999 }}>
            {!isOpen && (
                <button 
                    onClick={() => setIsOpen(true)}
                    style={{
                        width: '60px', height: '60px', borderRadius: '50%', backgroundColor: 'var(--accent)',
                        color: 'white', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.15)', cursor: 'pointer', transition: 'transform 0.2s'
                    }}
                    className="hover-scale"
                    title={`Buka ${storeName} Assistant`}
                >
                    <MessageCircle size={32} />
                </button>
            )}

            {isOpen && (
                <div style={{
                    width: '350px', height: '500px', backgroundColor: 'white', borderRadius: '16px',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.2)', display: 'flex', flexDirection: 'column',
                    overflow: 'hidden', border: '1px solid var(--border)'
                }}>
                    {/* Header */}
                    <div style={{
                        padding: '14px 16px', backgroundColor: 'var(--accent)', color: 'white',
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold', overflow: 'hidden' }}>
                            <Bot size={22} style={{ flexShrink: 0 }} />
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '0.95rem' }}>
                                {storeName} Assistant
                            </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button 
                                onClick={handleResetChat} 
                                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', display: 'flex', padding: '4px' }}
                                title="Mulai Ulang Percakapan"
                            >
                                <RotateCcw size={16} />
                            </button>
                            <button 
                                onClick={() => setIsOpen(false)} 
                                style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', display: 'flex', padding: '4px' }}
                                title="Tutup"
                            >
                                <X size={20} />
                            </button>
                        </div>
                    </div>

                    {/* Messages Area */}
                    <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', backgroundColor: 'var(--bg-main)' }}>
                        {messages.map((msg, idx) => (
                            <div key={idx} style={{
                                display: 'flex',
                                justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start'
                            }}>
                                <div 
                                    style={{
                                        maxWidth: '80%', padding: '12px 16px', borderRadius: '12px',
                                        backgroundColor: msg.sender === 'user' ? 'var(--accent)' : 'white',
                                        color: msg.sender === 'user' ? 'white' : 'var(--text-main)',
                                        border: msg.sender === 'bot' ? '1px solid var(--border)' : 'none',
                                        boxShadow: '0 2px 5px rgba(0,0,0,0.05)',
                                        lineHeight: '1.4',
                                        whiteSpace: msg.sender === 'bot' ? 'pre-wrap' : 'normal'
                                    }}
                                    dangerouslySetInnerHTML={msg.sender === 'bot' ? formatMessage(msg.text) : null}
                                >
                                    {msg.sender === 'user' ? msg.text : null}
                                </div>
                            </div>
                        ))}
                        {isLoading && (
                            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                                <div style={{ padding: '12px 16px', borderRadius: '12px', backgroundColor: 'white', border: '1px solid var(--border)' }}>
                                    <span className="typing-dots">Mengetik...</span>
                                </div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input Area */}
                    <form onSubmit={handleSend} style={{
                        padding: '16px', borderTop: '1px solid var(--border)', backgroundColor: 'white',
                        display: 'flex', gap: '8px'
                    }}>
                        <input 
                            type="text" 
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ketik pertanyaan Anda..."
                            style={{
                                flex: 1, padding: '10px 16px', borderRadius: '24px', border: '1px solid var(--border)',
                                outline: 'none', backgroundColor: 'var(--bg-input)'
                            }}
                        />
                        <button 
                            type="submit"
                            disabled={!input.trim() || isLoading}
                            style={{
                                width: '40px', height: '40px', borderRadius: '50%', backgroundColor: input.trim() && !isLoading ? 'var(--accent)' : 'var(--border)',
                                color: 'white', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                cursor: input.trim() && !isLoading ? 'pointer' : 'default', transition: 'background-color 0.2s'
                            }}
                        >
                            <Send size={18} style={{ marginLeft: '2px' }} />
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default ChatbotWidget;
