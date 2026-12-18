(function (global) {
  "use strict";

  const synth = global.speechSynthesis;
  const MAX_CHUNK_CHARS = 160;

  const playerState = {
    status: "idle", // "idle" | "playing" | "paused"
    queue: [], // Array<{ id, title, text }>
    queueIndex: 0,
    pieces: [],
    pieceIndex: 0,
    rate: 1.0,
    voiceURI: "",
    onChange: null,
  };

  function notify() {
    if (typeof playerState.onChange === "function") {
      const current = playerState.queue[playerState.queueIndex] || null;
      playerState.onChange({
        status: playerState.status,
        title: current ? current.title : "",
        queueIndex: playerState.queueIndex,
        queueLength: playerState.queue.length,
        pieceIndex: playerState.pieceIndex,
        pieceCount: playerState.pieces.length,
        rate: playerState.rate,
      });
    }
  }

  function splitIntoPieces(text) {
    const cleaned = String(text || "").replace(/\s+/g, " ").trim();
    if (!cleaned) return [];

    const sentences = cleaned.split(/(?<=[.!?।])\s+/);
    const pieces = [];

    sentences.forEach(function (sentence) {
      if (sentence.length <= MAX_CHUNK_CHARS) {
        pieces.push(sentence);
        return;
      }
      const words = sentence.split(" ");
      let current = "";
      words.forEach(function (word) {
        if ((current + " " + word).trim().length > MAX_CHUNK_CHARS && current) {
          pieces.push(current.trim());
          current = word;
        } else {
          current = (current + " " + word).trim();
        }
      });
      if (current) pieces.push(current.trim());
    });

    return pieces;
  }

  function findVoice(voiceURI) {
    if (!synth || !voiceURI) return null;
    const voices = synth.getVoices() || [];
    return voices.find(function (v) {
      return v.voiceURI === voiceURI;
    }) || null;
  }

  function speakCurrentPiece() {
    if (!synth) return;
    if (playerState.status !== "playing") return;

    const currentItem = playerState.queue[playerState.queueIndex];
    if (!currentItem) {
      stop();
      return;
    }

    if (playerState.pieceIndex >= playerState.pieces.length) {
      playerState.queueIndex += 1;
      if (playerState.queueIndex >= playerState.queue.length) {
        stop();
        return;
      }
      const nextItem = playerState.queue[playerState.queueIndex];
      playerState.pieces = splitIntoPieces(nextItem.text);
      playerState.pieceIndex = 0;
      notify();
      speakCurrentPiece();
      return;
    }

    const pieceText = playerState.pieces[playerState.pieceIndex];
    const utterance = new SpeechSynthesisUtterance(pieceText);
    utterance.rate = playerState.rate;
    const voice = findVoice(playerState.voiceURI);
    if (voice) utterance.voice = voice;

    utterance.onend = function () {
      if (playerState.status !== "playing") return;
      playerState.pieceIndex += 1;
      notify();
      speakCurrentPiece();
    };

    utterance.onerror = function () {
      if (playerState.status !== "playing") return;
      playerState.pieceIndex += 1;
      notify();
      speakCurrentPiece();
    };

    synth.speak(utterance);
  }

  function playItems(items) {
    if (!synth) return false;
    const queue = (items || [])
      .map(function (item) {
        const text = [item.title, item.excerpt].filter(Boolean).join(". ");
        return { id: item.id, title: item.title || "News item", text: text };
      })
      .filter(function (entry) {
        return entry.text.length > 0;
      });

    if (queue.length === 0) return false;

    synth.cancel();
    playerState.queue = queue;
    playerState.queueIndex = 0;
    playerState.pieces = splitIntoPieces(queue[0].text);
    playerState.pieceIndex = 0;
    playerState.status = "playing";
    notify();
    speakCurrentPiece();
    return true;
  }

  function pause() {
    if (!synth || playerState.status !== "playing") return;
    playerState.status = "paused";
    // Cancel instead of relying on browser pause/resume (Android fix).
    synth.cancel();
    notify();
  }

  function resume() {
    if (!synth || playerState.status !== "paused") return;
    playerState.status = "playing";
    notify();
    speakCurrentPiece();
  }

  function togglePlayPause() {
    if (playerState.status === "playing") {
      pause();
    } else if (playerState.status === "paused") {
      resume();
    }
  }

  function stop() {
    if (synth) synth.cancel();
    playerState.status = "idle";
    playerState.queue = [];
    playerState.queueIndex = 0;
    playerState.pieces = [];
    playerState.pieceIndex = 0;
    notify();
  }

  function setRate(rate) {
    const numeric = Number(rate);
    if (!Number.isFinite(numeric) || numeric < 0.5 || numeric > 2.5) return;
    playerState.rate = numeric;
    if (playerState.status === "playing") {
      synth.cancel();
      speakCurrentPiece();
    }
    notify();
  }

  function setVoice(voiceURI) {
    playerState.voiceURI = voiceURI || "";
    if (playerState.status === "playing") {
      synth.cancel();
      speakCurrentPiece();
    }
  }

  function getVoices() {
    if (!synth) return [];
    return synth.getVoices() || [];
  }

  function isSupported() {
    return Boolean(synth && global.SpeechSynthesisUtterance);
  }

  function setOnChange(cb) {
    playerState.onChange = cb;
  }

  global.NewsSpeech = {
    isSupported: isSupported,
    playItems: playItems,
    pause: pause,
    resume: resume,
    togglePlayPause: togglePlayPause,
    stop: stop,
    setRate: setRate,
    setVoice: setVoice,
    getVoices: getVoices,
    setOnChange: setOnChange,
  };
})(window);
