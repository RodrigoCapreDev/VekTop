from email.utils import parseaddr
from html import escape

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction

DUMMY_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
RESERVED_EXACT_DOMAINS = frozenset({"example.com", "example.net", "example.org", "localhost"})
RESERVED_SUFFIXES = (".example", ".invalid", ".local", ".test", ".localhost")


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
        if getattr(settings, "CELERY_TASK_ALWAYS_EAGER", False) or not getattr(
            settings, "CELERY_BROKER_URL", None
        ):
            task.apply(args=args, kwargs=kwargs)
        else:
            task.delay(*args, **kwargs)

    transaction.on_commit(_dispatch)
    return True


def render_email(*, title, intro, lines=(), action_label="", action_url="", footer="", brand="VetLine"):
    clean_lines = [str(line).strip() for line in lines if str(line).strip()]
    text_parts = [title, "", intro]
    if clean_lines:
        text_parts.append("")
        text_parts.extend(f"- {line}" for line in clean_lines)
    if action_url:
        text_parts.append("")
        if action_label:
            text_parts.append(f"{action_label}: {action_url}")
        else:
            text_parts.append(action_url)
    if footer:
        text_parts.extend(["", footer])
    text_body = "\n".join(text_parts).strip() + "\n"

    items_html = ""
    if clean_lines:
        rows = "".join(
            f"<li style='margin:0 0 6px;color:#334155;'>{escape(line)}</li>"
            for line in clean_lines
        )
        items_html = (
            "<ul style='margin:16px 0;padding:12px 16px 6px 28px;"
            "background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;'>"
            f"{rows}</ul>"
        )

    action_html = ""
    if action_url:
        safe_url = escape(action_url, quote=True)
        label = escape(action_label or "Abrir enlace")
        action_html = (
            "<p style='margin:22px 0 12px;'>"
            f"<a href='{safe_url}' style='display:inline-block;background:#0f766e;color:#ffffff;"
            "text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;'>"
            f"{label}</a></p>"
            "<p style='margin:0;font-size:12px;color:#64748b;word-break:break-all;'>"
            f"Si el botón no funciona, copiá y pegá este enlace en tu navegador:<br>{safe_url}</p>"
        )

    footer_html = (
        f"<p style='margin:20px 0 0;padding-top:14px;border-top:1px solid #e2e8f0;"
        f"font-size:12px;color:#64748b;'>{escape(footer)}</p>"
        if footer
        else ""
    )

    html_body = (
        "<!doctype html><html lang='es'><body style='margin:0;padding:24px 12px;"
        "background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;"
        "color:#0f172a;line-height:1.5;'>"
        "<div style='max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;"
        "border-radius:16px;padding:24px 28px;'>"
        f"<p style='margin:0 0 8px;font-size:13px;font-weight:600;color:#0f766e;'>{escape(brand)}</p>"
        f"<h1 style='margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;'>{escape(title)}</h1>"
        f"<p style='margin:0;font-size:14px;color:#334155;'>{escape(intro)}</p>"
        f"{items_html}{action_html}{footer_html}"
        "</div></body></html>"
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
