const chunkText = (text, { maxChars = 700, overlap = 100 } = {}) => {
    const normalized = String(text || '').replace(/\r\n/g, '\n').trim();

    if (!normalized) {
        return [];
    }

    if (normalized.length <= maxChars) {
        return [normalized];
    }

    const paragraphs = normalized
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean);
    const pieces = [];

    const pushLong = (value) => {
        const step = Math.max(1, maxChars - overlap);
        for (let index = 0; index < value.length; index += step) {
            pieces.push(value.slice(index, index + maxChars));
        }
    };

    for (const paragraph of paragraphs) {
        if (paragraph.length <= maxChars) {
            pieces.push(paragraph);
            continue;
        }

        const sentences = paragraph.split(/(?<=[.!?])\s+/);
        let current = '';

        for (const sentence of sentences) {
            if (sentence.length > maxChars) {
                if (current) {
                    pieces.push(current);
                    current = '';
                }
                pushLong(sentence);
                continue;
            }

            const combined = current ? `${current} ${sentence}` : sentence;
            if (combined.length > maxChars) {
                if (current) {
                    pieces.push(current);
                }
                current = sentence;
            } else {
                current = combined;
            }
        }

        if (current) {
            pieces.push(current);
        }
    }

    if (pieces.length < 2 || overlap <= 0) {
        return pieces;
    }

    return pieces.map((piece, index) => {
        if (index === 0) {
            return piece;
        }

        const tail = pieces[index - 1].slice(-overlap).trim();
        const merged = `${tail} ${piece}`.trim();
        return merged.length > maxChars + overlap ? piece : merged;
    });
};

module.exports = {
    chunkText,
};
