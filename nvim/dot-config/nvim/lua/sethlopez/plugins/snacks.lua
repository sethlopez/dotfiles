-- https://github.com/folke/snacks.nvim
return {
    "folke/snacks.nvim",
    priority = 1000,
    lazy = false,
    init = function()
        -- Toggles show their state in which-key.
        vim.api.nvim_create_autocmd("User", {
            pattern = "VeryLazy",
            once = true,
            callback = function()
                Snacks.toggle.option("wrap", { name = "Wrap" }):map("<leader>uw")
                Snacks.toggle.option("spell", { name = "Spelling" }):map("<leader>us")
                Snacks.toggle.line_number():map("<leader>ul")
                Snacks.toggle.diagnostics():map("<leader>ud")
                Snacks.toggle
                    .new({
                        id = "format_on_save",
                        name = "Format on Save",
                        get = function()
                            return not vim.g.disable_autoformat
                        end,
                        set = function(state)
                            vim.g.disable_autoformat = not state
                        end,
                    })
                    :map("<leader>uf")
                Snacks.toggle.zen():map("<leader>uz")
                Snacks.toggle.zoom():map("<leader>uZ")
            end,
        })
    end,
    opts = {
        bigfile = { enabled = true },
        dashboard = {
            enabled = true,
            preset = {
                keys = {
                    {
                        desc = "Restore Session",
                        icon = " ",
                        key = "s",
                        section = "session",
                    },
                    {
                        action = ":ene | startinsert",
                        desc = "New File",
                        icon = " ",
                        key = "n",
                    },
                    {
                        action = function()
                            require("snacks").picker.smart({ layout = { preset = "sethlopez-default" } })
                        end,
                        desc = "Find File",
                        icon = " ",
                        key = "f",
                    },
                    {
                        action = function()
                            require("snacks").picker.files({
                                layout = { preset = "sethlopez-default" },
                                cwd = vim.fn.stdpath("config"),
                            })
                        end,
                        desc = "Config Files",
                        icon = " ",
                        key = "c",
                    },
                    {
                        action = ":Lazy",
                        desc = "Lazy",
                        enabled = package.loaded.lazy ~= nil,
                        icon = "󰒲 ",
                        key = "l",
                    },
                    {
                        action = ":checkhealth",
                        desc = "Health",
                        icon = "󰛯 ",
                        key = "h",
                    },
                    {
                        action = ":qa",
                        desc = "Quit",
                        icon = " ",
                        key = "q",
                    },
                },
            },
            sections = {
                {
                    padding = 1,
                    section = "header",
                },
                {
                    padding = 1,
                    section = "startup",
                },
                {
                    icon = "󰥻",
                    -- indent = 2,
                    padding = 1,
                    section = "keys",
                    title = "Shortcuts",
                },
                {
                    icon = "󰝰",
                    -- indent = 2,
                    padding = 1,
                    section = "projects",
                    title = "Projects",
                },
                {
                    icon = "",
                    -- indent = 2,
                    section = "recent_files",
                    title = "Recent Files",
                },
            },
        },
        indent = {
            enabled = true,
            animate = {
                enabled = false,
            },
        },
        notifier = { enabled = true },
        picker = {
            enabled = true,
            prompt = "󰍉 ",
            show_empty = true,
            -- Rank recent and nearby files first, and show file names before paths.
            matcher = { frecency = true, cwd_bonus = true },
            formatters = { file = { filename_first = true } },
            actions = {
                -- Add the selected files to Claude Code as @mentions.
                claude_add = function(picker)
                    for _, item in ipairs(picker:selected({ fallback = true })) do
                        local path = Snacks.picker.util.path(item)
                        if path then
                            require("claudecode").send_at_mention(path)
                        end
                    end
                end,
            },
            layout = {
                cycle = false,
            },
            layouts = {
                ["sethlopez-default"] = {
                    layout = {
                        backdrop = 60,
                        border = "solid",
                        box = "horizontal",
                        height = 0.8,
                        min_width = 120,
                        width = 0.8,
                        {
                            border = "solid",
                            box = "vertical",
                            title = "{title} {live} {flags}",
                            { win = "input", height = 1, border = { "", "", "", "", "", " ", "", "" } },
                            { win = "list", border = "none" },
                        },
                        { win = "preview", title = "{preview}", border = "rounded", width = 0.5 },
                    },
                },
                ["sethlopez-dropdown"] = {
                    layout = {
                        backdrop = 60,
                        border = "solid",
                        box = "vertical",
                        height = 0.4,
                        min_height = 40,
                        min_width = 60,
                        width = 0.3,
                        { win = "preview", title = "{preview}", height = 0.4, border = "rounded" },
                        {
                            box = "vertical",
                            border = "none",
                            title = "{title} {live} {flags}",
                            title_pos = "center",
                            { win = "input", height = 1, border = { "", "", "", "", "", " ", "", "" } },
                            { win = "list", border = "none" },
                        },
                    },
                },
            },
            win = {
                input = {
                    keys = {
                        ["H"] = { "preview_scroll_left", mode = { "n" } },
                        ["J"] = { "preview_scroll_down", mode = { "n" } },
                        ["K"] = { "preview_scroll_up", mode = { "n" } },
                        ["L"] = { "preview_scroll_right", mode = { "n" } },
                        ["<c-y>"] = { "claude_add", mode = { "i", "n" } },
                    },
                },
            },
        },
        terminal = {
            enabled = true,
            win = {
                -- Pass every Esc to the terminal program. Leave terminal mode with <C-]>.
                keys = { term_normal = false },
                -- Use the editor's highlights so the terminal split matches its background.
                wo = { winhighlight = "" },
            },
        },
        words = { enabled = true },
    },
    keys = {
        {
            "<leader>.",
            function()
                Snacks.scratch()
            end,
            desc = "Toggle Scratch Buffer",
        },
        {
            "<leader>S",
            function()
                Snacks.scratch.select()
            end,
            desc = "Select Scratch Buffer",
        },
        {
            "<leader>bd",
            function()
                Snacks.bufdelete()
            end,
            desc = "Delete Buffer",
        },
        {
            "<leader>bo",
            function()
                Snacks.bufdelete.other()
            end,
            desc = "Delete Other Buffers",
        },
        {
            "<leader>go",
            function()
                Snacks.gitbrowse()
            end,
            mode = { "n", "x" },
            desc = "Open in Browser",
        },
        {
            "<leader><space>",
            function()
                Snacks.picker.smart({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Smart Find File",
        },
        {
            "<leader>,",
            function()
                Snacks.picker.buffers({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Buffers",
        },
        {
            "<leader>/",
            function()
                Snacks.picker.grep({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Grep",
        },
        {
            "<leader>:",
            function()
                Snacks.picker.command_history({
                    layout = {
                        preset = "sethlopez-dropdown",
                        preview = false,
                    },
                })
            end,
            desc = "Command History",
        },
        {
            "<leader>e",
            function()
                Snacks.picker.explorer()
            end,
            desc = "Explorer",
        },
        -- Terminal
        {
            "<leader>ft",
            function()
                Snacks.terminal.toggle()
            end,
            desc = "Toggle Terminal",
        },
        -- Find
        {
            "<leader>fc",
            function()
                Snacks.picker.files({
                    layout = {
                        preset = "sethlopez-default",
                    },
                    cwd = vim.fn.stdpath("config"),
                })
            end,
            desc = "Find Config File",
        },
        {
            "<leader>ff",
            function()
                Snacks.picker.files({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Find File",
        },
        {
            "<leader>fp",
            function()
                Snacks.picker.projects({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Find Project",
        },
        {
            "<leader>fr",
            function()
                Snacks.picker.recent({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Find Recent File",
        },
        -- Search
        {
            '<leader>s"',
            function()
                Snacks.picker.registers({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Registers",
        },
        {
            "<leader>sb",
            function()
                Snacks.picker.lines()
            end,
            desc = "Search Buffer",
        },
        {
            "<leader>sc",
            function()
                Snacks.picker.commands({
                    layout = {
                        preset = "sethlopez-dropdown",
                        preview = false,
                    },
                })
            end,
            desc = "Search Commands",
        },
        {
            "<leader>xd",
            function()
                Snacks.picker.diagnostics({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Diagnostics",
        },
        {
            "<leader>xD",
            function()
                Snacks.picker.diagnostics_buffer({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Buffer Diagnostics",
        },
        {
            "<leader>sh",
            function()
                Snacks.picker.help({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Help",
        },
        {
            "<leader>sH",
            function()
                Snacks.picker.highlights({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Highlights",
        },
        {
            "<leader>sg",
            function()
                Snacks.picker.icons({
                    layout = {
                        preset = "sethlopez-dropdown",
                        preview = false,
                    },
                })
            end,
            desc = "Search Glyphs",
        },
        {
            "<leader>sj",
            function()
                Snacks.picker.jumps({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Jumps",
        },
        {
            "<leader>sk",
            function()
                Snacks.picker.keymaps({
                    layout = {
                        preset = "sethlopez-dropdown",
                        preview = false,
                    },
                })
            end,
            desc = "Search Keymaps",
        },
        {
            "<leader>sl",
            function()
                Snacks.picker.loclist({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Location List",
        },
        {
            "<leader>sm",
            function()
                Snacks.picker.marks({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Marks",
        },
        {
            "<leader>sM",
            function()
                Snacks.picker.man({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Man Pages",
        },
        {
            "<leader>sq",
            function()
                Snacks.picker.qflist({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Quickfix List",
        },
        {
            "<leader>sr",
            function()
                Snacks.picker.resume()
            end,
            desc = "Resume Search",
        },
        {
            "<leader>su",
            function()
                Snacks.picker.undo({ layout = { preset = "sethlopez-default" } })
            end,
            desc = "Search Undo History",
        },
    },
}
