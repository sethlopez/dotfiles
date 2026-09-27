return {
    "lewis6991/gitsigns.nvim",
    event = { "BufReadPre", "BufNewFile" },
    opts = {},
    keys = {
        {
            "<leader>B",
            function()
                require("gitsigns").toggle_current_line_blame()
            end,
            desc = "Toggle Current Line [B]lame",
        },
    },
}
