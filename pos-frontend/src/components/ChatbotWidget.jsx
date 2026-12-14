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
        if (isOpen) {
            scrollToBottom();
        }
    }, [messages, isOpen]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (isLoading || !input.trim()) return;

        const trimmedText = input.trim();
        const userMessage = { sender: 'user', text: trimmedText };
        
        // Siapkan riwayat chat untuk dikirim (kecuali pesan sapaan awal indeks ke-0 dan pesan error)
        const historyToSend = messages
            .filter((m, idx) => idx > 0 && !m.isError)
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
            const replyText = response.data?.reply || 'Maaf, asisten belum dapat menghasilkan balasan saat ini. Silakan coba tanyakan kembali.';
            const botMessage = { sender: 'bot', text: replyText };
            setMessages((prev) => [...prev, botMessage]);
        } catch (error) {
            console.error('Chatbot error:', error);
            const fallbackMsg = 'Mohon maaf, saat ini asisten sedang memproses banyak permintaan atau koneksi terputus. Silakan coba tanyakan kembali ya! 🙏';
            const errorMsg = error.response?.data?.message || fallbackMsg;
            setMessages((prev) => [...prev, { sender: 'bot', text: errorMsg, isError: true }]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div style={{ position: 'fixed', bottom: '18px', right: '18px', zIndex: isOpen ? 60 : 45 }}>
            {!isOpen && (
                <button
                    type="button"
                    onClick={() => setIsOpen(true)}
                    style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '9999px',
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-foreground)',
                        border: '1px solid var(--accent-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: 'var(--shadow-md)',
                        cursor: 'pointer',
                        transition: 'transform 150ms ease, background-color 150ms ease',
                    }}
                    className="hover-scale"
                    title={`Buka ${storeName} Assistant`}
                    aria-label={`Buka ${storeName} Assistant`}
                >
                    <MessageCircle size={22} />
                </button>
            )}

            {isOpen && (
                <div style={{
                    width: '350px',
                    height: '490px',
                    backgroundColor: 'var(--bg-panel)',
                    borderRadius: '14px',
                    boxShadow: 'var(--shadow-xl)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    border: '1px solid var(--border)',
                }}>
                    {/* Header */}
                    <div style={{
                        padding: '12px 14px',
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-foreground)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, overflow: 'hidden' }}>
                            <Bot size={20} style={{ flexShrink: 0 }} />
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '0.9rem' }}>
                                {storeName} Assistant
                            </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                                type="button"
                                onClick={handleResetChat}
                                style={{ background: 'none', border: 'none', color: 'currentColor', opacity: 0.85, cursor: 'pointer', display: 'flex', padding: '4px' }}
                                title="Mulai Ulang Percakapan"
                            >
                                <RotateCcw size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                style={{ background: 'none', border: 'none', color: 'currentColor', cursor: 'pointer', display: 'flex', padding: '4px' }}
                                title="Tutup"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    {/* Messages Area */}
                    <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px', backgroundColor: 'var(--bg-app)' }}>
                        {messages.map((msg, idx) => (
                            <div key={idx} style={{
                                display: 'flex',
                                justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                            }}>
                                <div
                                    style={{
                                        maxWidth: '82%',
                                        padding: '10px 13px',
                                        borderRadius: '10px',
                                        backgroundColor: msg.sender === 'user' ? 'var(--accent)' : 'var(--bg-panel)',
                                        color: msg.sender === 'user' ? 'var(--accent-foreground)' : 'var(--text-main)',
                                        border: msg.sender === 'bot' ? '1px solid var(--border)' : 'none',
                                        boxShadow: 'var(--shadow-sm)',
                                        fontSize: '0.84rem',
                                        lineHeight: '1.45',
                                        whiteSpace: msg.sender === 'bot' ? 'pre-wrap' : 'normal',
                                    }}
                                    dangerouslySetInnerHTML={msg.sender === 'bot' ? formatMessage(msg.text) : null}
                                >
                                    {msg.sender === 'user' ? msg.text : null}
                                </div>
                            </div>
                        ))}
                        {isLoading && (
                            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                                <div style={{ padding: '10px 13px', borderRadius: '10px', backgroundColor: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                                    <span className="typing-dots">Mengetik...</span>
                                </div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input Area */}
                    <form onSubmit={handleSend} style={{
                        padding: '12px',
                        borderTop: '1px solid var(--border)',
                        backgroundColor: 'var(--bg-panel)',
                        display: 'flex',
                        gap: '8px',
                    }}>
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            maxLength={1000}
                            disabled={isLoading}
                            placeholder="Ketik pertanyaan Anda..."
                            className="premium-input"
                            style={{
                                flex: 1,
                                minHeight: '36px',
                                height: '36px',
                                borderRadius: '9999px',
                                padding: '0 14px',
                            }}
                        />
                        <button
                            type="submit"
                            disabled={!input.trim() || isLoading}
                            style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '9999px',
                                backgroundColor: input.trim() && !isLoading ? 'var(--accent)' : 'var(--bg-hover)',
                                color: input.trim() && !isLoading ? 'var(--accent-foreground)' : 'var(--text-muted)',
                                border: '1px solid var(--border)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: input.trim() && !isLoading ? 'pointer' : 'default',
                                flexShrink: 0,
                                transition: 'background-color 150ms ease',
                            }}
                        >
                            <Send size={16} style={{ marginLeft: '1px' }} />
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default ChatbotWidget;
