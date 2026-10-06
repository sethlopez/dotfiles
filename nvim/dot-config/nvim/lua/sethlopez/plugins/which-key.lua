-- https://github.com/folke/which-key.nvim
return {
    "folke/which-key.nvim",
    event = "VeryLazy",
    opts = {
        preset = "classic",
        spec = {
            { "<leader>a", group = "Claude" },
            { "<leader>b", group = "Buffers" },
            { "<leader>c", group = "Code" },
            { "<leader>d", group = "Debug" },
            { "<leader>f", group = "Find", icon = "󰍉" },
            { "<leader>g", group = "Git" },
            { "<leader>h", group = "Hunks" },
            { "<leader>q", group = "Sessions" },
            { "<leader>s", group = "Search", icon = "󰍉" },
            { "<leader>u", group = "Toggles" },
            { "<leader>x", group = "Diagnostics and Lists" },
        },
    },
    keys = {
        {
            "<leader>?",
            function()
                require("which-key").show({ global = false })
            end,
            desc = "Buffer Keymaps",
        },
    },
}
