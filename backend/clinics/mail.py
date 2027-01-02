from email.utils import parseaddr
from html import escape
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction

logger = logging.getLogger(__name__)

DUMMY_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
RESERVED_EXACT_DOMAINS = frozenset({"example.com", "example.net", "example.org", "localhost"})
RESERVED_SUFFIXES = (".example", ".invalid", ".local", ".test", ".localhost")
DEFAULT_LOGO_URL = "https://vetline.app/brand/logo-horizontal-light.png"


def email_delivery_enabled():
    backend = getattr(settings, "EMAIL_BACKEND", DUMMY_BACKEND)
    return bool(backend) and backend != DUMMY_BACKEND


def is_blocked_recipient(address):
    cleaned = str(address or "").strip().lower()
    if not cleaned or "@" not in cleaned:
        return True
    _, _, domain = cleaned.rpartition("@")
    domain = domain.strip(".")
    if not domain or "." not in domain and domain != "localhost":
        return True
    if domain in RESERVED_EXACT_DOMAINS:
        return True
    return domain.endswith(RESERVED_SUFFIXES)


def format_sender(display_name=None):
    default_name, address = parseaddr(getattr(settings, "DEFAULT_FROM_EMAIL", ""))
    address = address.strip() or "avisos@mail.vetline.app"
    name = " ".join(str(display_name or default_name or "VetLine").replace('"', "").split())
    if not name:
        return address
    if any(ch in name for ch in ",;<>()[]@\\:"):
        return f'"{name}" <{address}>'
    return f"{name} <{address}>"


def enqueue_email_task(task, *args, **kwargs):
    if not email_delivery_enabled():
        return False

    def _dispatch():
        try:
            if getattr(settings, "CELERY_TASK_ALWAYS_EAGER", False) or not getattr(
                settings, "CELERY_BROKER_URL", None
            ):
                task.apply(args=args, kwargs=kwargs)
            else:
                task.delay(*args, **kwargs)
        except Exception:
            logger.exception(
                "No se pudo encolar el correo %s", getattr(task, "name", task)
            )

    transaction.on_commit(_dispatch)
    return True


def render_email(
    *,
    title,
    intro,
    lines=(),
    details=(),
    steps_title="",
    steps=(),
    badge="",
    greeting="",
    preheader="",
    action_label="",
    action_url="",
    action_hint="",
    footer="",
    brand="VetLine",
    brand_subtitle="",
):
    clean_details = [
        (str(label).strip(), str(value).strip())
        for label, value in details
        if str(label).strip() and str(value).strip()
    ]
    clean_lines = [str(line).strip() for line in lines if str(line).strip()]
    clean_steps = [str(step).strip() for step in steps if str(step).strip()]

    # Plain-text version (clean, readable, complete).
    text_parts = []
    if brand_subtitle:
        text_parts.append(f"{brand} · {brand_subtitle}")
    else:
        text_parts.append(brand)
    text_parts.append("=" * min(48, len(text_parts[0])))
    text_parts.append("")
    if greeting:
        text_parts.append(greeting)
        text_parts.append("")
    text_parts.extend([title, "", intro])
    if clean_details:
        text_parts.append("")
        text_parts.extend(f"- {label}: {value}" for label, value in clean_details)
    if clean_lines:
        text_parts.append("")
        text_parts.extend(f"- {line}" for line in clean_lines)
    if action_url:
        text_parts.append("")
        text_parts.append(f"{action_label or 'Abrir enlace'}: {action_url}")
        if action_hint:
            text_parts.append(action_hint)
    if clean_steps:
        text_parts.append("")
        if steps_title:
            text_parts.append(steps_title)
        text_parts.extend(f"{idx}. {step}" for idx, step in enumerate(clean_steps, start=1))
    if footer:
        text_parts.extend(["", footer])
    text_parts.extend(["", "VetLine · Toda tu veterinaria conectada · vetline.app"])
    text_body = "\n".join(text_parts).strip() + "\n"

    # HTML version (table-based, Outlook/Gmail/Apple Mail safe).
    logo_url = getattr(settings, "EMAIL_BRAND_LOGO_URL", DEFAULT_LOGO_URL) or DEFAULT_LOGO_URL
    safe_logo = escape(logo_url, quote=True)
    safe_brand = escape(brand)
    safe_preheader = escape(preheader or intro)

    badge_html = ""
    if badge:
        badge_html = (
            "<td align='right' valign='middle' style='padding-left:12px;'>"
            "<span style='display:inline-block;background:#f0fdfa;border:1px solid #99f6e4;"
            "color:#0f766e;font-size:11px;font-weight:700;letter-spacing:0.4px;"
            f"text-transform:uppercase;padding:5px 10px;border-radius:999px;'>{escape(badge)}</span>"
            "</td>"
        )

    subtitle_html = ""
    if brand_subtitle:
        subtitle_html = (
            f"<div style='margin-top:4px;font-size:12px;font-weight:600;color:#475569;'>"
            f"{escape(brand_subtitle)}</div>"
        )

    greeting_html = ""
    if greeting:
        greeting_html = (
            f"<p style='margin:0 0 6px;font-size:14px;font-weight:600;color:#0f766e;'>"
            f"{escape(greeting)}</p>"
        )

    details_html = ""
    if clean_details:
        rows = []
        last_idx = len(clean_details) - 1
        for idx, (label, value) in enumerate(clean_details):
            border = "" if idx == last_idx else "border-bottom:1px solid #e2e8f0;"
            rows.append(
                "<tr>"
                f"<td valign='top' style='padding:10px 14px;{border}font-size:13px;"
                f"color:#64748b;width:38%;'>{escape(label)}</td>"
                f"<td valign='top' style='padding:10px 14px;{border}font-size:13.5px;"
                f"font-weight:600;color:#0f172a;word-break:break-word;'>{escape(value)}</td>"
                "</tr>"
            )
        details_html = (
            "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
            "style='margin:20px 0;background:#f8fafc;border:1px solid #e2e8f0;"
            "border-radius:10px;border-collapse:separate;'>"
            f"{''.join(rows)}</table>"
        )

    lines_html = ""
    if clean_lines:
        rows = "".join(
            f"<li style='margin:0 0 6px;color:#334155;font-size:14px;'>{escape(line)}</li>"
            for line in clean_lines
        )
        lines_html = (
            "<ul style='margin:16px 0;padding:12px 16px 6px 28px;"
            "background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;'>"
            f"{rows}</ul>"
        )

    action_html = ""
    fallback_html = ""
    if action_url:
        safe_url = escape(action_url, quote=True)
        label = escape(action_label or "Abrir enlace")
        hint_html = (
            f"<p style='margin:10px 0 0;font-size:12px;color:#64748b;'>{escape(action_hint)}</p>"
            if action_hint
            else ""
        )
        action_html = (
            "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
            "style='margin:24px 0 8px;'><tr><td align='left'>"
            f"<a href='{safe_url}' style='display:inline-block;background:#0f766e;"
            "color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;"
            "line-height:1.2;padding:13px 26px;border-radius:8px;'>"
            f"{label}</a>{hint_html}</td></tr></table>"
        )
        fallback_html = (
            "<div style='margin:18px 0 0;padding:12px 14px;background:#f8fafc;"
            "border:1px solid #e2e8f0;border-radius:8px;'>"
            "<p style='margin:0 0 4px;font-size:12px;color:#64748b;'>"
            "Si el botón no abre, copiá y pegá este enlace en tu navegador:</p>"
            "<p style='margin:0;font-size:12px;line-height:1.45;color:#0f766e;"
            "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;"
            f"word-break:break-all;'>{safe_url}</p></div>"
        )

    steps_html = ""
    if clean_steps:
        step_rows = []
        for idx, step in enumerate(clean_steps, start=1):
            step_rows.append(
                "<tr>"
                "<td valign='top' width='30' style='padding:0 10px 10px 0;'>"
                "<span style='display:inline-block;width:22px;height:22px;line-height:22px;"
                "text-align:center;border-radius:999px;background:#f0fdfa;"
                "border:1px solid #99f6e4;color:#0f766e;font-size:12px;font-weight:700;'>"
                f"{idx}</span></td>"
                f"<td valign='top' style='padding:1px 0 10px;font-size:13.5px;"
                f"line-height:1.5;color:#334155;'>{escape(step)}</td>"
                "</tr>"
            )
        heading_html = (
            f"<p style='margin:0 0 12px;font-size:13px;font-weight:700;color:#0f293a;'>"
            f"{escape(steps_title)}</p>"
            if steps_title
            else ""
        )
        steps_html = (
            "<div style='margin:22px 0 0;padding-top:18px;border-top:1px solid #e2e8f0;'>"
            f"{heading_html}"
            "<table role='presentation' width='100%' cellpadding='0' cellspacing='0'>"
            f"{''.join(step_rows)}</table></div>"
        )

    footer_html = (
        f"<p style='margin:18px 0 0;padding-top:14px;border-top:1px solid #e2e8f0;"
        f"font-size:12px;line-height:1.5;color:#64748b;'>{escape(footer)}</p>"
        if footer
        else ""
    )

    html_body = (
        "<!doctype html><html lang='es'><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'></head>"
        "<body style='margin:0;padding:0;background:#f1f5f9;"
        "font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;"
        "color:#0f172a;-webkit-font-smoothing:antialiased;'>"
        f"<div style='display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;'>"
        f"{safe_preheader}</div>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
        "style='background:#f1f5f9;padding:28px 12px;'>"
        "<tr><td align='center'>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
        "style='max-width:580px;background:#ffffff;border:1px solid #e2e8f0;"
        "border-top:4px solid #0f766e;border-radius:14px;overflow:hidden;'>"
        "<tr><td style='padding:24px 28px 18px;border-bottom:1px solid #f1f5f9;'>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0'><tr>"
        "<td align='left' valign='middle'>"
        f"<img src='{safe_logo}' alt='{safe_brand}' width='126' height='42' "
        "style='display:block;border:0;height:auto;max-width:136px;font-size:20px;"
        "font-weight:700;color:#0f766e;'/>"
        f"{subtitle_html}</td>"
        f"{badge_html}</tr></table></td></tr>"
        "<tr><td style='padding:24px 28px 26px;'>"
        f"{greeting_html}"
        f"<h1 style='margin:0 0 12px;font-size:22px;line-height:1.28;letter-spacing:-0.3px;"
        f"color:#0f293a;'>{escape(title)}</h1>"
        f"<p style='margin:0;font-size:15px;line-height:1.6;color:#334155;'>{escape(intro)}</p>"
        f"{details_html}{lines_html}{action_html}{steps_html}{fallback_html}{footer_html}"
        "</td></tr></table>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' "
        "style='max-width:580px;'><tr><td align='center' style='padding:16px 12px 4px;"
        "font-size:12px;color:#64748b;'>"
        "VetLine · Toda tu veterinaria conectada · "
        "<a href='https://vetline.app' style='color:#0f766e;text-decoration:none;font-weight:600;'>"
        "vetline.app</a></td></tr></table>"
        "</td></tr></table></body></html>"
    )
    return text_body, html_body


def send_transactional_email(
    *,
    to,
    subject,
    text,
    html=None,
    from_name=None,
    reply_to=None,
    tags=None,
    allow_reserved=False,
):
    if not email_delivery_enabled():
        return {"sent": False, "skipped": "disabled", "provider_ref": ""}

    raw_recipients = [to] if isinstance(to, str) else list(to or [])
    recipients = []
    for item in raw_recipients:
        addr = str(item or "").strip()
        if not addr:
            continue
        if not allow_reserved and is_blocked_recipient(addr):
            continue
        recipients.append(addr)

    if not recipients:
        return {"sent": False, "skipped": "blocked_recipient", "provider_ref": ""}

    resolved_reply_to = None
    if reply_to is not None:
        raw_reply = [reply_to] if isinstance(reply_to, str) else list(reply_to)
        resolved_reply_to = [r.strip() for r in raw_reply if str(r or "").strip()] or None
    else:
        default_reply = getattr(settings, "EMAIL_REPLY_TO", "").strip()
        if default_reply:
            resolved_reply_to = [default_reply]

    message = EmailMultiAlternatives(
        subject=" ".join(str(subject).split()),
        body=text,
        from_email=format_sender(from_name),
        to=recipients,
        reply_to=resolved_reply_to,
    )
    if html:
        message.attach_alternative(html, "text/html")
    if tags:
        message.tags = list(tags)

    message.send(fail_silently=False)
    status = getattr(message, "anymail_status", None)
    provider_ref = getattr(status, "message_id", None) or ""
    return {"sent": True, "skipped": "", "provider_ref": str(provider_ref)}
