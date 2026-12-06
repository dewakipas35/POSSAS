<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Kode Verifikasi Pendaftaran Toko</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            background-color: #f8fafc;
            color: #1e293b;
            margin: 0;
            padding: 0;
            -webkit-font-smoothing: antialiased;
        }
        .container {
            max-width: 540px;
            margin: 30px auto;
            background-color: #ffffff;
            border-radius: 16px;
            overflow: hidden;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
            border: 1px solid #e2e8f0;
        }
        .header {
            background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
            padding: 32px 24px;
            text-align: center;
            color: #ffffff;
        }
        .header h1 {
            margin: 0;
            font-size: 22px;
            font-weight: 800;
            letter-spacing: -0.02em;
        }
        .header p {
            margin: 6px 0 0 0;
            font-size: 13px;
            opacity: 0.9;
        }
        .content {
            padding: 32px 28px;
        }
        .greeting {
            font-size: 16px;
            font-weight: 700;
            color: #0f172a;
            margin-bottom: 12px;
        }
        .text {
            font-size: 14px;
            line-height: 1.6;
            color: #475569;
            margin-bottom: 24px;
        }
        .otp-wrapper {
            background-color: #f1f5f9;
            border: 2px dashed #cbd5e1;
            border-radius: 12px;
            padding: 20px;
            text-align: center;
            margin: 24px 0;
        }
        .otp-label {
            font-size: 12px;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #64748b;
            font-weight: 700;
            margin-bottom: 8px;
        }
        .otp-code {
            font-size: 36px;
            font-weight: 800;
            letter-spacing: 8px;
            color: #2563eb;
            font-family: 'Courier New', Courier, monospace;
        }
        .warning {
            font-size: 12.5px;
            color: #64748b;
            line-height: 1.5;
            background-color: #fffbeb;
            border-left: 4px solid #f59e0b;
            padding: 12px 14px;
            border-radius: 6px;
            margin-top: 20px;
        }
        .footer {
            background-color: #f8fafc;
            padding: 20px;
            text-align: center;
            border-top: 1px solid #e2e8f0;
            font-size: 12px;
            color: #94a3b8;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>POS Kasir Digital</h1>
            <p>Verifikasi Pendaftaran Toko Baru</p>
        </div>
        <div class="content">
            <div class="greeting">Halo, {{ $ownerName }}! 👋</div>
            <div class="text">
                Terima kasih telah mendaftarkan toko <strong>{{ $storeName }}</strong>. Gunakan kode verifikasi (OTP) berikut untuk menyelesaikan aktivasi akun toko Anda:
            </div>

            <div class="otp-wrapper">
                <div class="otp-label">Kode Verifikasi (OTP)</div>
                <div class="otp-code">{{ $otp }}</div>
            </div>

            <div class="warning">
                ⏱️ Kode ini hanya berlaku selama <strong>15 menit</strong>.<br>
                🔒 Jangan berikan kode ini kepada siapapun termasuk pihak POS.
            </div>
        </div>
        <div class="footer">
            &copy; {{ date('Y') }} POS Kasir Digital System. All rights reserved.
        </div>
    </div>
</body>
</html>