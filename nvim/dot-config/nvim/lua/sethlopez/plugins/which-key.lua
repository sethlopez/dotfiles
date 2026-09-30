-- https://github.com/folke/which-key.nvim
return {
    "folke/which-key.nvim",
    event = "VeryLazy",
    opts = {
        preset = "classic",
        spec = {
            { "<leader>f", group = "[F]ind", icon = "󰍉" },
            { "<leader>s", group = "[S]earch", icon = "󰍉" },
            -- LSP maps are buffer-local, and which-key hides groups with no maps.
            { "<leader>l", group = "[L]SP" },
            { "<leader>lg", group = "[L]SP [G]oto" },
            { "<leader>lt", group = "[L]SP [T]oggle" },
        },
    },
    keys = {
        {
            "<leader>?",
            function()
                require("which-key").show({ global = false })
            end,
            desc = "Buffer local keymaps (which-key)",
        },
    },
}
