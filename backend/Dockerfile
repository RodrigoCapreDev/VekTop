FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && pip check
COPY . .
RUN chmod -R a+rX /app \
    && groupadd --gid 1000 vetline \
    && useradd --uid 1000 --gid 1000 --create-home --shell /usr/sbin/nologin vetline \
    && install -d -o vetline -g vetline /srv/static /srv/beat
ENV HOME=/home/vetline
USER 1000:1000
EXPOSE 8000
CMD ["gunicorn", "config.wsgi:application", "--bind=0.0.0.0:8000", "--access-logfile=-", "--error-logfile=-"]
