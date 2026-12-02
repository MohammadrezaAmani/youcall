FROM python:3.13-slim
WORKDIR /app
RUN pip install --no-cache-dir 'aiohttp>=3.13.3,<4'
COPY app.py .
CMD ["python", "app.py"]
