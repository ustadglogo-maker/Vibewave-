insert into public.platform_feature_flags(feature_key,enabled,country_codes)
values
 ('feed_enabled',true,array['*']),
 ('media_uploads_enabled',true,array['*']),
 ('comments_enabled',true,array['*']),
 ('following_enabled',true,array['*']),
 ('radio_enabled',true,array['*']),
 ('live_enabled',false,array['*']),
 ('chat_enabled',false,array['*']),
 ('wallet_enabled',false,array['*']),
 ('payments_enabled',false,array['*']),
 ('ads_enabled',false,array['*']),
 ('subscriptions_enabled',false,array['*']),
 ('verification_enabled',false,array['*']),
 ('monetization_enabled',false,array['*']),
 ('data_sales_enabled',false,array['NG']),
 ('ai_moderation_enabled',false,array['*']),
 ('stories_enabled',false,array['*']),
 ('marketplace_enabled',false,array['*']),
 ('calls_enabled',false,array['*'])
on conflict(feature_key) do nothing;