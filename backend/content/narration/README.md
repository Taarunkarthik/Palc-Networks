# Recordings for read-aloud

One recording for each slide, topic and role note of the prepared lessons. The file name comes from the text it speaks, which `narrationParts()` in `frontend/public/narration.js` prepares. If that text changes, the portal no longer finds the recording and a voice on the trainee's own device reads the text instead.

The voice is synthetic: `af_heart` from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). The recordings were made on a computer without sending the lessons to an outside service. The portal does not need the voice software to play them.

`npm run test:browser` lists every prepared slide or note that needs a new recording.
