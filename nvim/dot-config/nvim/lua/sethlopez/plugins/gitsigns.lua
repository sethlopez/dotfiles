return {
    "lewis6991/gitsigns.nvim",
    event = { "BufReadPre", "BufNewFile" },
    opts = {
        on_attach = function(buf)
            local gitsigns = require("gitsigns")
            local function map(mode, keys, func, desc)
                vim.keymap.set(mode, keys, func, { buffer = buf, desc = desc })
            end

            -- In diff mode, ]c and [c keep their built-in meaning.
            map("n", "]h", function()
                if vim.wo.diff then
                    vim.cmd.normal({ "]c", bang = true })
                else
                    gitsigns.nav_hunk("next")
                end
            end, "Next Hunk")
            map("n", "[h", function()
                if vim.wo.diff then
                    vim.cmd.normal({ "[c", bang = true })
                else
                    gitsigns.nav_hunk("prev")
                end
            end, "Prev Hunk")
            map("n", "]H", function()
                gitsigns.nav_hunk("last")
            end, "Last Hunk")
            map("n", "[H", function()
                gitsigns.nav_hunk("first")
            end, "First Hunk")

            map("n", "<leader>hs", function()
                gitsigns.stage_hunk()
            end, "Stage Hunk")
            map("n", "<leader>hr", function()
                gitsigns.reset_hunk()
            end, "Reset Hunk")
            map("x", "<leader>hs", function()
                gitsigns.stage_hunk({ vim.fn.line("."), vim.fn.line("v") })
            end, "Stage Lines")
            map("x", "<leader>hr", function()
                gitsigns.reset_hunk({ vim.fn.line("."), vim.fn.line("v") })
            end, "Reset Lines")
            map("n", "<leader>hS", function()
                gitsigns.stage_buffer()
            end, "Stage Buffer")
            map("n", "<leader>hR", function()
                gitsigns.reset_buffer()
            end, "Reset Buffer")
            map("n", "<leader>hp", function()
                gitsigns.preview_hunk_inline()
            end, "Preview Hunk")
            map("n", "<leader>hb", function()
                gitsigns.blame_line({ full = true })
            end, "Blame Line")
            map("n", "<leader>hB", function()
                gitsigns.blame()
            end, "Blame Buffer")
            map("n", "<leader>hd", function()
                gitsigns.diffthis()
            end, "Diff This")

            map({ "o", "x" }, "ih", function()
                gitsigns.select_hunk()
            end, "Inside Hunk")
        end,
    },
    keys = {
        {
            "<leader>gb",
            function()
                require("gitsigns").toggle_current_line_blame()
            end,
            desc = "Toggle Line Blame",
        },
        { "<leader>gd", "<cmd>Gitsigns diff<CR>", desc = "Diff Repository" },
    },
}
