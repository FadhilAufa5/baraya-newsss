<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Berhenti Berlangganan - BarayaNews</title>
    <style>
        body {
            margin: 0;
            padding: 24px 16px;
            background-color: #f9fafb;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            color: #111827;
        }
        .card {
            max-width: 520px;
            margin: 48px auto;
            background-color: #ffffff;
            border-radius: 12px;
            border: 1px solid #e5e7eb;
            overflow: hidden;
        }
        .header {
            background-color: #ffffff;
            border-bottom: 1px solid #e5e7eb;
            color: #111827;
            padding: 24px 28px 18px 28px;
        }
        .header h1 {
            margin: 8px 0 0 0;
            font-size: 20px;
            font-weight: 700;
        }
        .body {
            padding: 24px 28px 28px 28px;
            line-height: 1.6;
            font-size: 14px;
            color: #374151;
        }
        .btn {
            display: inline-block;
            margin-top: 16px;
            padding: 9px 16px;
            border-radius: 6px;
            border: 1px solid #d1d5db;
            background-color: #ffffff;
            color: #111827;
            text-decoration: none;
            font-weight: 600;
            font-size: 13px;
        }
    </style>
</head>
<body>
    <div class="card">
        <div class="header">
            <span style="font-size:12px; font-weight:700; letter-spacing:0.06em; color:#6b7280;">BARAYANEWS</span>
            <h1>Berhenti Berlangganan Berhasil</h1>
        </div>
        <div class="body">
            <p>Halo <strong>{{ $user->name }}</strong>,</p>
            <p>
                Alamat email <strong>{{ $user->email }}</strong> telah dihapus dari daftar penerima
                <strong>Newsletter Mingguan BarayaNews</strong>. Anda tidak akan lagi menerima rangkuman berita mingguan.
            </p>
            <p>
                Akun BarayaNews Anda tetap aktif dan masih dapat digunakan untuk membaca berita maupun berkomentar di situs kami.
            </p>
            <a href="{{ url('/') }}" class="btn">Kembali ke BarayaNews</a>
        </div>
    </div>
</body>
</html>
