-- https://github.com/coder/claudecode.nvim
return {
    "coder/claudecode.nvim",
    dependencies = { "folke/snacks.nvim" },
    -- Start the WebSocket server after startup so an external `claude --ide` finds it.
    event = "VeryLazy",
    opts = {
        terminal = { provider = "snacks", split_side = "right", split_width_percentage = 0.4 },
    },
    keys = {
        { "<leader>ac", "<cmd>ClaudeCode<CR>", desc = "Toggle Claude" },
        { "<leader>af", "<cmd>ClaudeCodeFocus<CR>", desc = "Focus Claude" },
        { "<leader>ar", "<cmd>ClaudeCode --resume<CR>", desc = "Resume Claude" },
        { "<leader>aC", "<cmd>ClaudeCode --continue<CR>", desc = "Continue Claude" },
        { "<leader>am", "<cmd>ClaudeCodeSelectModel<CR>", desc = "Select Claude Model" },
        { "<leader>ab", "<cmd>ClaudeCodeAdd %<CR>", desc = "Add Buffer to Claude" },
        { "<leader>as", "<cmd>ClaudeCodeSend<CR>", mode = "x", desc = "Send Selection to Claude" },
        { "<leader>as", "<cmd>ClaudeCodeTreeAdd<CR>", ft = "snacks_picker_list", desc = "Add File to Claude" },
        { "<leader>aa", "<cmd>ClaudeCodeDiffAccept<CR>", desc = "Accept Claude Diff" },
        { "<leader>ad", "<cmd>ClaudeCodeDiffDeny<CR>", desc = "Deny Claude Diff" },
    },
}
