// The text toolbar lives in a sibling component from the text tool, so the tool registers
// itself here while the text mode is active. The toolbar button then drives the same tool
// state (including the text currently being edited).
let activeTextTool = null;

const setActiveTextTool = tool => {
    activeTextTool = tool || null;
};

const getActiveTextTool = () => activeTextTool;

export {
    getActiveTextTool,
    setActiveTextTool
};
