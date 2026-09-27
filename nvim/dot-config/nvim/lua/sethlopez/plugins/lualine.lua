return {
    "nvim-lualine/lualine.nvim",
    event = "VeryLazy",
    dependencies = {
        "nickkadutskyi/jb.nvim",
        "nvim-tree/nvim-web-devicons",
    },
    config = function()
        -- jb colors section a by project and section z by mode. This statusline shows
        -- the mode in a and the branch in z, so swap them.
        local theme = vim.deepcopy(require("lualine.themes.jb"))
        for _, mode in pairs(theme) do
            mode.a, mode.z = mode.z, mode.a
        end

        -- A diagnostic-colored block with dark text. lualine rejects integer colors, and
        -- Normal has no background when jb is transparent.
        local function block(group)
            return function()
                local hl = vim.api.nvim_get_hl(0, { name = group, link = false })
                local normal = vim.api.nvim_get_hl(0, { name = "Normal", link = false })
                return {
                    bg = hl.fg and string.format("#%06x", hl.fg),
                    fg = string.format("#%06x", normal.bg or 0),
                }
            end
        end

        require("lualine").setup({
            options = {
                component_separators = "",
                disabled_filetypes = {
                    statusline = {
                        "snacks_dashboard",
                    },
                },
                icons_enabled = vim.g.have_nerd_font,
                -- ignore_focus = { "help" },
                section_separators = "",
                refresh = {
                    events = {
                        "WinEnter",
                        "BufEnter",
                        "BufWritePost",
                        "SessionLoadPost",
                        "FileChangedShellPost",
                        "VimResized",
                        "Filetype",
                        "CursorMoved",
                        "CursorMovedI",
                        "ModeChanged",
                        "DiagnosticChanged",
                    },
                },
                theme = theme,
            },
            sections = {
                lualine_a = { "mode" },
                lualine_b = {
                    {
                        "location",
                        fmt = function(str)
                            return str:gsub("%s+", "")
                        end,
                    },
                    "progress",
                    "selectioncount",
                    "searchcount",
                },
                lualine_c = {
                    {
                        "filename",
                        padding = 1,
                        path = 1,
                    },
                    "filetype",
                    "filesize",
                },
                lualine_x = {
                    "lsp_status",
                    "encoding",
                    {
                        "fileformat",
                        symbols = {
                            unix = "LF",
                            dos = "CRLF",
                            mac = "CR",
                        },
                    },
                },
                lualine_y = {
                    {
                        "diagnostics",
                        diagnostics_color = {
                            hint = block("DiagnosticHint"),
                            info = block("DiagnosticInfo"),
                            warn = block("DiagnosticWarn"),
                            error = block("DiagnosticError"),
                        },
                        sections = { "hint", "info", "warn", "error" },
                        symbols = {
                            hint = "",
                            info = "",
                            warn = "",
                            error = "",
                        },
                    },
                },
                lualine_z = {
                    {
                        "branch",
                        icons_enabled = false,
                    },
                },
            },
            inactive_sections = {
                lualine_c = {
                    {
                        "location",
                        fmt = function(str)
                            return str:gsub("%s+", "")
                        end,
                    },
                    "progress",
                    "filename",
                },
                lualine_x = {},
            },
        })
    end,
}
