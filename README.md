# Storyframe AI Video Studio

An AI-backed video workflow: a prompt is converted to a script and storyboard, generated scene stills, image-to-video clips, speech narration, and a merged MP4. Missing credentials and provider failures are reported; there is no mock media generation.

## Run locally

Requirements: Node.js 20+, npm, FFmpeg on `PATH`, and persistent writable local storage.

```bash
cp .env.example .env
# Set OpenAI and Replicate credentials and a compatible model version
npm install
npm run db:generate
npm run db:push
npm run dev
# In a second terminal, start the durable background worker
npm run worker
```

Open http://localhost:3000. SQLite stores project/scene records. The worker polls queued projects and persists real stage progress. Generated media is saved in `public/generated` and served by Next.js.

## Provider setup

- **OpenAI**: get an API key at https://platform.openai.com/api-keys. Server-side adapters use `POST /v1/chat/completions` for a JSON storyboard, `POST /v1/images/generations` for scene images, and `POST /v1/audio/speech` for MP3 narration. Model ids are configurable in `.env`; model availability and image-size support depend on your account. Docs: https://platform.openai.com/docs/api-reference/chat/create, https://platform.openai.com/docs/api-reference/images/create, https://platform.openai.com/docs/api-reference/audio/createSpeech.
- **Replicate**: get a token at https://replicate.com/account/api-tokens. Select an actual image-to-video model and version on Replicate, set `REPLICATE_VIDEO_VERSION`, and set `REPLICATE_IMAGE_INPUT_FIELD` to the input key documented for that model (often `image`, but model-dependent). The worker uploads input images and creates/polls predictions. Docs: https://replicate.com/docs/reference/http and https://replicate.com/docs/topics/predictions/create-a-prediction. Usage is billed by the provider; a model version is not fabricated in this repository.
- API keys are only read in server-side code and the worker.

## Notes and deployment

Selected duration guides the storyboard, but actual clip duration and motion depend on the chosen model and may not precisely match the requested runtime. Long videos can incur significant API costs. FFmpeg is required. For production, use a managed database, shared object storage, durable queue, authentication/ownership, rate limits and data cleanup. Do not expose this starter publicly without these safeguards.
