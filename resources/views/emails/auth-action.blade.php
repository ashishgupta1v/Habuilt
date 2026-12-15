<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $mailSubject }}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#f7f8f2;color:#24291d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.5;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #dce1d3;border-radius:16px;padding:28px;">
        <tr>
            <td>
                <p style="margin:0 0 12px;font-size:14px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#435a1e;">Habuilt</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#24291d;">{{ $headline }}</h1>
                <p style="margin:0 0 20px;font-size:15px;color:#3d4435;">{{ $bodyText }}</p>
                <p style="margin:0 0 20px;">
                    <a href="{{ $actionUrl }}" style="display:inline-block;padding:12px 20px;background:#a3d944;color:#1b2310;font-weight:600;font-size:15px;text-decoration:none;border-radius:10px;">{{ $actionLabel }}</a>
                </p>
                <p style="margin:0 0 12px;font-size:13px;color:#5c6552;">{{ $footnote }}</p>
                <p style="margin:0;font-size:12px;color:#6f7865;word-break:break-all;">If the button does not work, open this link:<br>{{ $actionUrl }}</p>
            </td>
        </tr>
    </table>
</body>
</html>
